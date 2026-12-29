// check-ios.mjs: the guards of the iPhone app. One script; it ends with status 1 on any hit.
//
//   node ios/tools/check-ios.mjs
//
// What it keeps out, under ios/ and in .github/workflows/ios-*.yml:
//
//   (a) signing material, secrets and billed machines, in whatever form a workflow or a
//       settings file writes them: a certificate, key, profile, keychain, account export,
//       certificate request, signed app or archive, or a copy of ios/Local.xcconfig; a
//       signing identity; a build that may sign or asks Xcode for a profile anywhere but
//       tools/phone.sh, on the owner's Mac (M6), and tools/store.sh, for the App Store; the first
//       in a workflow other than as its dry run or its proof, and the second's upload in any
//       workflow but ios-store.yml, whose trigger, secrets and signing step are held line for line
//       (workflow.store), and whose four secrets no other workflow of the repository names; a secret
//       in any other place; and, read in every text file whole (comments, ios/README.md and this file
//       included, since a value is never needed to name a rule): a team setting given
//       anything but a reference ($(SNOWLIGHT_TEAM), the value ios/Local.xcconfig holds on
//       the Mac that installs the app on the owner's phone, M6), a team value on a line that
//       says team, an App ID's prefix, the phone builds' separate identifier, a signing
//       identity or a personal team (each names a person), an iPhone's id, ECID, serial
//       number or name, and an email address (an Apple ID) that is not a placeholder of a
//       reserved domain; and an ios/.gitignore that stops ignoring Local.xcconfig (and any
//       copy of it), the build's folder or the project;
//   (b) words: any way for a view to draw text that did not come from its screen model,
//       and any text SnowlightCore hands out through its public surface;
//       and a view laid out by the device's screen, idiom or orientation, or by a length
//       the size of a screen;
//   (c) impurity in SnowlightCore: the device's clock or zone, the process's environment,
//       the network (but for the site's data folder, written once in Files/SiteFiles.swift,
//       which makes the site's file names below it in one form, the two live roots, written
//       once each in Files/LiveAddress.swift, which makes the four live files' addresses at a
//       root in one form, and the site's own address, written once in Files/SitePages.swift, which
//       makes the three pages' that Settings links to in one form; none reads anything), a formatter, a pattern engine, a crash path, any import but
//       Foundation; in the kit and the app, the device's clock and zone read anywhere but in
//       Net/DeviceClock.swift and there in any but its three forms, and the network named
//       anywhere but in Net/LiveFetcher.swift, Net/SiteFetcher.swift and, for the system's one
//       monitor of it, Net/PhoneOnline.swift (and the tour's guard, (g)), and the disk anywhere but
//       in Net/KeptFiles.swift, and there other than as copies of public files, in one folder left
//       out of the backup (net.kept); the live fetcher may
//       reach only an address SnowlightCore made for one of the four live files, the three the site's page
//       reads and a day's own, named by a real calendar day alone,
//       at the two live roots the site's build names (all held to the site's own files) or at a
//       root the site's list names that passes the site's rule for one, and the site's fetcher
//       only a file SnowlightCore named below the site's data folder, each by GET, with no body, cookie, credential,
//       cache or redirect and only its own headers, each setting written once in its one form
//       and the request sent as set, the only tag sent the caller's own, of a struct whole that
//       only that file makes or reads; the two addresses a person may take out of a school's page,
//       the site's link to it and the call to its phone, made only in Files/SchoolLink.swift, each in
//       one form and from a checked id or ten digits, and no other text that calls, writes or mails
//       anywhere (core.link), and the share sheet opened only by Shell/Shown.swift, over the one text
//       SnowlightCore made for it (view.share); Net/ logs nothing and each of its files imports only the
//       modules named for it, none that draws; and the readers are made and started in one
//       place each, never by the tour (route steps 3 and 11, rules device.clock and net.*);
//       and in the tests: the clock, the zone, the environment or the network
//       (but in ThisMachineTests.swift), a process started (but the exit tests of
//       JSONReadTestsAppleStops.swift), a skipped test, a test kept from one platform, a
//       count of tests that is not the committed one, a Swift test run in CI whose zone is
//       UTC or not stated; the same in the UI tests (ios/UITests/), which have their own
//       committed count;
//   (d) golden families that no test reads, and tests that name a family that is not there;
//   (e) debug code that a release build would hold: the picture tour's folder is outside
//       the words rules, so every line of code in it must sit inside `#if DEBUG`;
//   (f) a glyph that is not flat: every .svg is one plain path filled #000, with no mask,
//       no variable, no currentColor, no stroke, no transform, no style and no opacity;
//   (g) the map engine (M3 2.1, 2.4): MapLibre imported or an MLN name used outside the
//       kit's Map/ and Tour/ folders; the kit's package line for it other than the pinned
//       one; a map view made other than from style text (init(frame:styleJSON:)), or a
//       style loaded by address (styleURL, reloadStyle); the network named in tour code
//       outside the tour's network guard; and, from M3 step 3a2: a literal of the map's
//       names file (Map/MapNames.swift) that is not a source, layer or image of the
//       committed styles or a property one of their layers reads, a placeholder
//       export-style.mjs writes, the path of a file committed under Map/Styles/, Map/Fonts/ or
//       Map/Glow/, or a program the shaders' text there holds (map.names), or one of the site's own
//       six addresses, each written once and
//       read beside the site's files (map.address); the bundle, a URL or a file read as text in
//       any kit file but Map/MapResources.swift, and there in one form only (map.resources);
//       the engine's network settings named in any kit file but Map/MapEngine.swift, and there
//       in other than its own lines (map.engine); from R36, which gives a release build its map:
//       a map host made anywhere but in Map/MapFeed.swift, twice, a map view but in
//       Map/MapHost.swift, once (each also in debug code), or the feed started on a launch of
//       the picture tour, or with neither a school nor the country's map to show (map.host);
//       and where the phone is asked for anywhere but in Pick/PhoneLocation.swift, and there
//       other than as one reading after a tap, with the app's one sentence (map.location); and
//       the app's own page in iOS Settings, whose address Pick/PhoneSettings.swift alone makes,
//       in one form (view.settings); and the profile inside the app and a notice of the phone's own,
//       which Shell/ThisInstall.swift alone reads and makes, each in one form, so the one notice is
//       the one that says this copy of the app stops opening (phone.install); and the one key with
//       which an iPhone gives the map 120 frames a second, in each file an app's own Info.plist is
//       made of (map.rate);
//   (h) what keeps an ordinary iPhone upright and still gives the open iPhone Duo its whole inner
//       screen: project.yml's one orientation line, upright alone, and nowhere the key that asks
//       for the full screen, with which the Duo draws the app scaled (duo.window);
//   (i) the Lock Screen's widgets: held to every rule of a view, drawn as SnowlightCore says and read through the
//       kit's own Net/ in its small form alone; the app leaves them the home school's id in one shared folder and
//       nothing else; and the project that builds them adds to the app's own target the two extensions, this one and
//       (j), one app group and the app's own address alone, so the app is the same with them and without them
//       (widget.lock);
//   (j) the live card in Messages: the app's part there (ios/Card/) is held to every rule of a view, reads
//       through the kit's own Net/ in one form, keeps what a card last said and nothing else, opens its
//       school in the app and nothing else, never sends, inserts or asks who is in the chat, asks for no
//       permission and no entitlement; the kit looks for it inside the app in one form (card.extension);
//       and the address is the site's link to the school with one mark and one day after it, taken from
//       a message only where it is that very text again, as is the app's own of a school (core.card).
//
// It reads code, not comments. It skips itself and ios/README.md: both must be able to
// name what is banned. The one exception is the values of (a) above, which it reads
// everywhere. Its lists of names are lists: what a list leaves out passes. The
// locks that need no list are the compiler's (the word tables, ShownText's initializer and
// every string form of SnowlightCore are not public) and the public-surface rule below.
//
// It tests itself first, on every run: a list of small samples, at least one per rule,
// each of which must be refused by the rule it is listed under. A sample that passes is
// itself a failure, and so is a clean sample that is refused.
//
// Node's built-in modules only: it needs no `npm ci`. It imports the site's list of
// banned words from web/scripts/check-copy.mjs, which needs Node 22.18 or newer.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');

// Where things are -------------------------------------------------------------------------

const SELF = 'ios/tools/check-ios.mjs';
const README = 'ios/README.md';
const KIT = 'ios/SnowlightKit/Sources/';
const APP = 'ios/App/';
/** The app's part in Messages (j): it draws and reads, so every rule of a view holds for it too. */
const CARD = 'ios/Card/';
const CORE = 'ios/SnowlightCore/Sources/';
const CORE_WORDS = 'ios/SnowlightCore/Sources/SnowlightCore/Words/';
const CORE_SCREENS = 'ios/SnowlightCore/Sources/SnowlightCore/Screens/';
const CORE_TESTS = 'ios/SnowlightCore/Tests/';
const TEST_FILES = 'ios/SnowlightCore/Tests/SnowlightCoreTests/';
/** The UI tests (M1 6.3): run on the macos-26 job only, so counted on their own. */
const UI_TESTS = 'ios/UITests/';
const UI_TEST_COUNT = 'ios/tools/ui-test-count.txt';
const GOLDEN = 'ios/SnowlightCore/Tests/SnowlightCoreTests/Fixtures/golden/';
const SHOWN = 'ios/SnowlightKit/Sources/SnowlightKit/Shell/Shown.swift';
const NAMES = 'ios/SnowlightKit/Sources/SnowlightKit/Shell/Names.swift';
const WINDOW_STYLE = 'ios/SnowlightKit/Sources/SnowlightKit/Shell/WindowStyle.swift';
/** The schools picked on the phone (lane PICK): the other view file that holds the settings store, which SnowlightCore reads and writes (ChosenSchools). */
const SCHOOL_STORE = 'ios/SnowlightKit/Sources/SnowlightKit/Shell/SchoolStore.swift';
/** The view files that may hold the settings store and hand it to SnowlightCore. */
/** The one file of the friends that keeps their group (SnowlightCore's FriendsBook). */
const FRIENDS_STORE = 'ios/SnowlightKit/Sources/SnowlightKit/Friends/FriendsStore.swift';
const STORE_FILES = new Set([WINDOW_STYLE, SCHOOL_STORE, FRIENDS_STORE]);
/**
 * The one view file that knows which phone the app runs on (the iPhone Duo has an outside
 * screen, and no documented call says so). It alone may hold these two names and read
 * ProcessInfo, the simulator's way to hand over the simulated phone's model; it hands out
 * one Bool. Every other rule holds in it.
 */
const THIS_PHONE = 'ios/SnowlightKit/Sources/SnowlightKit/Shell/ThisPhone.swift';
const THIS_PHONE_NAMES = new Set(['hw.machine', 'SIMULATOR_MODEL_IDENTIFIER']);
const THIS_PHONE_READS = 'ProcessInfo';
const TEST_COUNT = 'ios/tools/test-count.txt';
const APP_WORDS_SWIFT = 'ios/SnowlightCore/Sources/SnowlightCore/Words/AppWords.swift';
const APP_WORDS_LIST = 'ios/tools/app-words.txt';
const APP_FORMAT = 'ios/SnowlightCore/Sources/SnowlightCore/Words/AppFormat.swift';
/** The 12 month names of AppWords.months, in calendar order (M1 4.2a, RD-7 (a)). */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const LOCAL_CONFIG = 'ios/Local.xcconfig';
/** The script that signs on the owner's Mac (M6). */
const PHONE_SCRIPT_PATH = 'ios/tools/phone.sh';
/**
 * (a) The one workflow that signs, and the script it signs with ("To the App Store" in README.md). The
 * parts that keep the four values where they belong are held line for line (comments and empty lines
 * aside): what starts it, whose repository it is, that it looks only at whether each value is there, the
 * one step that gets them, and the last step, which removes the key. A change to one is made here and
 * there in the same commit, on purpose.
 */
const STORE_WORKFLOW = '.github/workflows/ios-store.yml';
const STORE_SCRIPT_PATH = 'ios/tools/store.sh';
const STORE_BLOCKS = [
  ['the trigger, a push to release/ios alone', [
    'on:',
    '  push:',
    '    branches:',
    '      - release/ios',
  ]],
  ['one upload at a time', [
    'concurrency:',
    '  group: ios-store',
    '  cancel-in-progress: false',
  ]],
  ['the look at whether the four values are there', [
    '  look:',
    '    name: are the four values there',
    "    if: github.repository == 'viaate/jsalcards' && github.ref == 'refs/heads/release/ios'",
    '    runs-on: ubuntu-24.04',
    '    timeout-minutes: 5',
    '    outputs:',
    '      ready: ${{ steps.values.outputs.ready }}',
    '    steps:',
    '      - id: values',
    '        env:',
    "          HAS_APP_STORE_KEY_ID: ${{ secrets.APP_STORE_KEY_ID != '' }}",
    "          HAS_APP_STORE_ISSUER_ID: ${{ secrets.APP_STORE_ISSUER_ID != '' }}",
    "          HAS_APP_STORE_KEY_P8: ${{ secrets.APP_STORE_KEY_P8 != '' }}",
    "          HAS_APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID != '' }}",
    '        run: |',
    '          set -euo pipefail',
    '          missing=""',
    '          for name in APP_STORE_KEY_ID APP_STORE_ISSUER_ID APP_STORE_KEY_P8 APPLE_TEAM_ID; do',
    '            has="HAS_$name"',
    '            if [ "${!has}" != true ]; then missing="$missing $name"; fi',
    '          done',
    '          if [ -n "$missing" ]; then',
    '            echo "Nothing was sent to Apple. Not set in this repository\'s secrets yet:$missing."',
    '            echo "ready=no" >> "$GITHUB_OUTPUT"',
    '          else',
    '            echo "ready=yes" >> "$GITHUB_OUTPUT"',
    '          fi',
  ]],
  ["the upload's condition", [
    '  upload:',
    '    needs: look',
    "    if: needs.look.outputs.ready == 'yes'",
  ]],
  ['the one step that signs', [
    '      - name: Sign it and send it to Apple',
    '        timeout-minutes: 25',
    '        env:',
    '          APP_STORE_KEY_ID: ${{ secrets.APP_STORE_KEY_ID }}',
    '          APP_STORE_ISSUER_ID: ${{ secrets.APP_STORE_ISSUER_ID }}',
    '          APP_STORE_KEY_P8: ${{ secrets.APP_STORE_KEY_P8 }}',
    '          APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}',
    '        run: bash ios/tools/store.sh upload',
  ]],
  ["the key's folder removed last, however the run ends", [
    "      - name: Remove the key's folder",
    '        if: always()',
    '        run: bash ios/tools/store.sh clean',
  ]],
];

/** The ignore file that keeps Local.xcconfig, which holds the owner's team, out of every commit (M6). */
const IOS_GITIGNORE = 'ios/.gitignore';
const THIS_MACHINE = 'ThisMachineTests.swift';
/**
 * The one test file that starts a process, in Swift Testing's exit tests, and the one that asks
 * which platform it is on, whole and once in the form below: the numbers that stop Apple's own
 * strtod are handed to Apple's JSONDecoder in a child process that must stop (LEAD-RULINGS R34).
 */
const JUDGE_STOPS = 'ios/SnowlightCore/Tests/SnowlightCoreTests/JSONReadTestsAppleStops.swift';
const JUDGE_PLATFORM = '#if canImport(Darwin)\nlet judgeReadsNumbersWithApplesStrtod = true\n#else\nlet judgeReadsNumbersWithApplesStrtod = false\n#endif\n';
/**
 * The Bool of that form, which would let any test leave itself out on the Mac: named in JUDGE_STOPS
 * and, to pick between two values alone (`? :`), in the file of the judge's own tests, nowhere else.
 */
const JUDGE_TESTS = 'ios/SnowlightCore/Tests/SnowlightCoreTests/JSONReadTests.swift';
const JUDGE_ASKED = /(?<![A-Za-z0-9_])judgeReadsNumbersWithApplesStrtod(?![A-Za-z0-9_])/;
const JUDGE_ASKED_BUT_TO_PICK = /(?<![A-Za-z0-9_])judgeReadsNumbersWithApplesStrtod(?! \? )/;
const WORKFLOWS = '.github/workflows/';

/** (g) The map engine (M3 2.1): imported and named only in these two kit folders. */
const MAP_DIR = 'ios/SnowlightKit/Sources/SnowlightKit/Map/';
const TOUR_DIR = 'ios/SnowlightKit/Sources/SnowlightKit/Tour/';
/** The kit's manifest, and the one package line it may hold for a package fetched by address. */
const KIT_PACKAGE = 'ios/SnowlightKit/Package.swift';
const MAP_PACKAGE_LINE = '.package(url: "https://github.com/maplibre/maplibre-gl-native-distribution", exact: "7.1.0"),';
/** A package line of a package in this repository: the other kind the kit's manifest may hold. */
const LOCAL_PACKAGE_LINE = /^\.package\(path: "[^"\\]*"\),?$/;
/** The map view's subclass (M3 3a2), whose super.init must be the style text's too. */
const MAP_VIEW_FILE = `${MAP_DIR}SnowlightMapView.swift`;
/** The two tour files that may name the network (rule tour.network): the guard, and part 2's live tour. */
const TOUR_NETWORK_FILES = new Set([`${TOUR_DIR}TourNetwork.swift`, `${TOUR_DIR}LiveTour.swift`]);
/**
 * (b) The one place the kit and the app may use raw memory (rule code.unsafe): the tour's
 * measure (route step 3) reads the app's footprint with task_info, which hands its answer back
 * only through a pointer, once, in this form, in Tour/TourMeasure.swift. Every other line of
 * the tour, and of that file, is held to code.unsafe as the rest of the kit is.
 */
const TOUR_MEASURE = `${TOUR_DIR}TourMeasure.swift`;
const TOUR_MEASURE_READ = /withUnsafeMutablePointer\s*\(\s*to\s*:\s*&\s*info\s*\)\s*\{\s*pointer\s+in\s*pointer\s*\.\s*withMemoryRebound\s*\(\s*to\s*:\s*integer_t\s*\.\s*self\s*,\s*capacity\s*:\s*Int\s*\(\s*count\s*\)\s*\)\s*\{\s*words\s+in\s*task_info\s*\(\s*mach_task_self_\s*,\s*task_flavor_t\s*\(\s*TASK_VM_INFO\s*\)\s*,\s*words\s*,\s*&\s*count\s*\)\s*\}\s*\}/;
/** (g) The one kit file that may hold the map's names as string literals (rule map.names, M3 2.4). */
const MAP_NAMES = `${MAP_DIR}MapNames.swift`;
/** (g) The committed styles whose source, layer and image names map.names allows. */
const MAP_STYLE_FILES = [`${MAP_DIR}Styles/dark.json`, `${MAP_DIR}Styles/light.json`];
/** (g) The folders below Map/ whose committed files map.names allows by path. */
const MAP_FILE_FOLDERS = [`${MAP_DIR}Styles/`, `${MAP_DIR}Fonts/`, `${MAP_DIR}Glow/`];
/** (g) The light's shaders, whose programs map.names allows: each written `vertex` or `fragment`, its type and its name. */
const MAP_PROGRAMS = `${MAP_DIR}Glow/glow.msl`;
const PROGRAM_NAME = /^(?:vertex|fragment) [A-Za-z0-9]+ (glow_[a-z_]+)\(/gm;
/** (g) The style export, whose placeholders map.names allows: each written `const NAME = 'snowlight-...:/';`. */
const EXPORT_STYLE = 'ios/tools/export-style.mjs';
const PLACEHOLDER_CONST = /^const [A-Z_]+ = '(snowlight-[a-z-]+:\/)';/gm;
/**
 * (g) The one kit file that may name Bundle and URL and turn a file into text (rule
 * map.resources, M3 2.4, MC-B21), in exactly one form: String(contentsOf: <url>, encoding: .utf8).
 */
const MAP_RESOURCES = `${MAP_DIR}MapResources.swift`;
const RESOURCE_TEXT_FORM = /^String\s*\(\s*contentsOf\s*:\s*[A-Za-z_][A-Za-z0-9_]*\s*,\s*encoding\s*:\s*\.\s*utf8\s*\)/;
/**
 * (g) Where a map is made in a build a person installs (rule map.host, R36): the feed makes the
 * app's one host, the map behind its pages' panels, and a host its one view. Anywhere
 * else only debug code makes one (the picture tour's host, in the root view). The root view
 * starts the feed, which is what reads the site's files and makes the host, in one form: with
 * a school chosen, or while the country's map is to have its lights with none (`readsCountry`: behind
 * Pick's panel on the open iPhone Duo, R36f, and once Pick was put off), and never on a launch of the picture tour or of a UI test.
 */
const MAP_FEED = `${MAP_DIR}MapFeed.swift`;
const MAP_HOST = `${MAP_DIR}MapHost.swift`;
const MAP_FEED_START = /(?<![A-Za-z0-9_])maps\s*\.\s*start\s*\(/;
const MAP_FEED_START_FORM = /if RootView\.readsLive, schools\.chosen\.home != nil \|\| readsCountry \{\s*maps\.start\(site: site, school: live\)\s*\}/;
const MAP_HOST_CALL = /(?<![A-Za-z0-9_])(?:MapHost|SnowlightMapView)\s*(?:\.\s*init\s*)?\(/;
/**
 * (g) The addresses Map/MapNames.swift may hold (rule map.address), each as it is written there
 * and with the site's file that holds the same: the street tiles', in the one line of the styles
 * that names them, and the credit's four links. The app's map asks no other host for a tile, and
 * its credit opens no other page.
 */
const MAP_ADDRESSES = [
  { literal: '\\"tiles\\":[\\"snowlight-tiles:/{z}/{x}/{y}\\"]', site: null },
  { literal: '\\"url\\":\\"https://tiles.openfreemap.org/planet\\"', site: ['web/src/map/basemap/openfreemap.ts', "const TILEJSON_URL = 'https://tiles.openfreemap.org/planet';"] },
  { literal: 'https://openfreemap.org', site: ['web/src/map/basemap/openfreemap.ts', '<a href="https://openfreemap.org" '] },
  { literal: 'https://www.openmaptiles.org/', site: ['web/src/map/basemap/openfreemap.ts', '<a href="https://www.openmaptiles.org/" '] },
  { literal: 'https://www.openstreetmap.org/copyright', site: ['web/src/map/basemap/openfreemap.ts', '<a href="https://www.openstreetmap.org/copyright" '] },
  { literal: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md', site: ['web/src/map/basemap/attribution.ts', '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" '] },
];
/** (g) The one form in which Map/MapResources.swift makes a link of one of them. */
const MAP_LINK = /(?<![A-Za-z0-9_])URL\s*\(\s*string\s*:/;
const MAP_LINK_FORM = /^URL\(string: address\)$/;
/**
 * (g) How the map engine reaches the network (rule map.engine): Map/MapEngine.swift's own lines,
 * each there once, and no other line of it that names the session, its settings or a text. The
 * same settings as the app's readers in Net/ (nothing kept, no cookie, no credential), and a
 * User-Agent and an Accept-Language of the app's own. And each request passes through the file's one
 * delegate, kept as long as the app runs (the engine holds it weakly), whose lines are MAP_ENGINE_PLAIN's,
 * one after another: a piece of a file, and only a piece, is asked for with "Accept-Encoding: identity",
 * since a host cuts a zipped answer's piece out of the zipped file; and a file's first piece never "only if
 * it is new", since an app from before that kept the zipped one.
 */
const MAP_ENGINE = `${MAP_DIR}MapEngine.swift`;
const MAP_ENGINE_LINES = [
  'let configuration = URLSessionConfiguration.ephemeral',
  'configuration.urlCache = nil',
  'configuration.requestCachePolicy = .reloadIgnoringLocalCacheData',
  'configuration.httpCookieStorage = nil',
  'configuration.httpCookieAcceptPolicy = .never',
  'configuration.httpShouldSetCookies = false',
  'configuration.urlCredentialStorage = nil',
  'configuration.httpMaximumConnectionsPerHost = 8',
  'configuration.httpAdditionalHeaders = ["User-Agent": "Snowlight", "Accept-Language": "en"]',
  'MLNNetworkConfiguration.sharedManager.sessionConfiguration = configuration',
  'private static let plain = PlainRanges()',
  'MLNNetworkConfiguration.sharedManager.delegate = MapEngine.plain',
];
const MAP_ENGINE_PLAIN = [
  'final class PlainRanges: NSObject, MLNNetworkConfigurationDelegate, Sendable {',
  'func willSend(_ request: NSMutableURLRequest) -> NSMutableURLRequest {',
  'guard let piece = request.value(forHTTPHeaderField: "Range") else {',
  'return request',
  '}',
  'request.setValue("identity", forHTTPHeaderField: "Accept-Encoding")',
  'if piece.hasPrefix("bytes=0-") {',
  'request.setValue(nil, forHTTPHeaderField: "If-None-Match")',
  'request.setValue(nil, forHTTPHeaderField: "If-Modified-Since")',
  '}',
  'return request',
  '}',
  '}',
];
const MAP_ENGINE_NAMES = /URL|[cC]onfiguration|MLN|"/;
/**
 * (g) Where the phone is (rule map.location; lane PICK, R36). One file asks for it, once, after
 * a tap on "Use my location": Pick/PhoneLocation.swift. No other file of the kit or the app, the
 * tour included, names a type of CoreLocation that asks or answers where the phone is, or turns
 * the map engine's own location on; the map and the tour import CoreLocation for a point's type
 * alone (CLLocationCoordinate2D), and no other file imports it. In that file: one permission, while the app is in use; one reading, and never a
 * stream of them, a region watched, a heading, a place looked up by the system or a reading in
 * the background; and what is read goes to one place, the ranking on the phone
 * (SnowlightCore's PhonePlace, whose numbers no other module can read). project.yml holds the
 * one sentence iOS asks with, and no other location key.
 */
const PHONE_LOCATION = 'ios/SnowlightKit/Sources/SnowlightKit/Pick/PhoneLocation.swift';
const LOCATION_NAMES = /(?<![A-Za-z0-9_])(?:showsUserLocation|locationManager|userTrackingMode|setUserTrackingMode|showsUserHeadingIndicator)(?![A-Za-z0-9_])/;
const LOCATION_IMPORT = /^[ \t]*(?:@[A-Za-z_]+[ \t]+)*import[ \t]+(?:[a-z]+[ \t]+)?CoreLocation(?![A-Za-z0-9_])/m;
const LOCATION_TYPES = /(?<![A-Za-z0-9_])(?:CLLocation(?:Manager[A-Za-z0-9_]*|Update|SourceInformation)?|CLServiceSession|CLMonitor|CLGeocoder|CLBackgroundActivitySession|kCL[A-Za-z0-9_]*)(?![A-Za-z0-9_])/;
/** What Pick/PhoneLocation.swift holds, each once in its one form. */
const LOCATION_FORMS = [
  [/(?<![A-Za-z0-9_])request[A-Za-z]*Authorization(?![A-Za-z0-9_])/, /manager\s*\.\s*requestWhenInUseAuthorization\s*\(\s*\)/, 'the one permission, while the app is in use (manager.requestWhenInUseAuthorization())'],
  [/(?<![A-Za-z0-9_])requestLocation(?![A-Za-z0-9_])/, /manager\s*\.\s*requestLocation\s*\(\s*\)/, 'the one reading (manager.requestLocation())'],
  [/(?<![A-Za-z0-9_])coordinate(?![A-Za-z0-9_])/, /PhonePlace\s*\(\s*latitude\s*:\s*last\s*\.\s*coordinate\s*\.\s*latitude\s*,\s*longitude\s*:\s*last\s*\.\s*coordinate\s*\.\s*longitude\s*\)/, 'the reading handed to the ranking on the phone alone (PhonePlace(latitude: last.coordinate.latitude, longitude: last.coordinate.longitude))'],
];
const LOCATION_NEVER = /(?<![A-Za-z0-9_])(?:start(?:Updating|Monitoring|Ranging)[A-Za-z]*|liveUpdates|allowsBackgroundLocationUpdates|requestState|requestHistoricalLocations|CLServiceSession|CLMonitor|CLGeocoder|CLBackgroundActivitySession|showsUserLocation|userTrackingMode|setUserTrackingMode|showsUserHeadingIndicator)(?![A-Za-z0-9_])/;
/**
 * (g) The app's own page in iOS Settings (rule view.settings; lead R37), where a person may let the
 * app know where the phone is after all: Pick/PhoneSettings.swift makes its address of iOS's own
 * text, once, in this form, and names UIApplication and a URL nowhere else. No other file of the
 * kit or the app may name either (view.device, view.network).
 */
const PHONE_SETTINGS = 'ios/SnowlightKit/Sources/SnowlightKit/Pick/PhoneSettings.swift';
const PHONE_SETTINGS_FORM = /static\s+var\s+page\s*:\s*URL\?\s*\{\s*URL\s*\(\s*string\s*:\s*UIApplication\s*\.\s*openSettingsURLString\s*\)\s*\}/;
const PHONE_SETTINGS_NAMES = /(?<![A-Za-z0-9_])(?:URL|UIApplication)(?![A-Za-z0-9_])/;
/**
 * (g) When this copy of the app stops opening (rule phone.install; lead R39). One file reads the
 * signing profile iOS keeps inside the app, and hands its bytes to one place, SnowlightCore's
 * InstallEnd, which finds one date in them; it alone makes a notice of the phone's own, one, which
 * does not repeat, asked for only after a tap; and it alone asks whether the phone is set to 24
 * hours. No other file of the kit or the app, the tour included, names the framework that shows
 * notices, but for the function in Shell/Shown.swift that gives this one its words. So the app has no
 * notice of a closing, which it could not keep the promise of (R39), and none from a server.
 */
const THIS_INSTALL = 'ios/SnowlightKit/Sources/SnowlightKit/Shell/ThisInstall.swift';
const NOTICE_NAMES = /(?<![A-Za-z0-9_])(?:UN(?:User|Mutable|Notification|TimeInterval|Calendar|Location|Push|Text|Authorization)[A-Za-z0-9_]*|UserNotifications|registerForRemoteNotifications|remoteNotification)(?![A-Za-z0-9_])/;
/** The two names Shell/Shown.swift may hold, once each: the import, and the type its function takes. */
const NOTICE_WORDS = /^import UserNotifications$|func giveNoticeWords\(to content: UNMutableNotificationContent, from text: ShownText\)/m;
/** What Shell/ThisInstall.swift holds, each once in its one form: [the name, the form, what it is]. */
const INSTALL_FORMS = [
  [/(?<![A-Za-z0-9_])Bundle(?![A-Za-z0-9_])/, /guard let place = Bundle\.main\.url\(forResource: "embedded", withExtension: "mobileprovision"\)/, 'the profile inside the app (Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"))'],
  [/(?<![A-Za-z0-9_])bytes(?![A-Za-z0-9_])/, /let bytes = try\? Data\(contentsOf: place\) else \{\s*return nil\s*\}\s*return InstallEnd\(profile: bytes\)/, "the profile's bytes, handed to SnowlightCore's InstallEnd alone"],
  [/(?<![A-Za-z0-9_])autoupdatingCurrent(?![A-Za-z0-9_])/, /let cycle: Locale\.HourCycle = Locale\.autoupdatingCurrent\.hourCycle(?![A-Za-z0-9_.])/, 'whether the phone is set to 24 hours (let cycle: Locale.HourCycle = Locale.autoupdatingCurrent.hourCycle)'],
  [/\.\s*current(?![A-Za-z0-9_])/, /UNUserNotificationCenter\.current\(\)/, "the phone's own notices (UNUserNotificationCenter.current())"],
  [/(?<![A-Za-z0-9_])requestAuthorization(?![A-Za-z0-9_])/, /notices\.requestAuthorization\(options: \[\.alert, \.sound\]\)/, 'the one question iOS asks (notices.requestAuthorization(options: [.alert, .sound]))'],
  [/(?<![A-Za-z0-9_])isAllowed(?![A-Za-z0-9_])/, /private func isAllowed\(\)|\} else if await isAllowed\(\) \{\s*await setNotice\(\)/, 'that question asked by the button alone', 2],
  [/(?<![A-Za-z0-9_])UN[A-Za-z]*Trigger(?![A-Za-z0-9_])/, /UNTimeIntervalNotificationTrigger\(timeInterval: wait, repeats: false\)/, 'one notice that does not repeat (UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false))'],
  [/(?<![A-Za-z0-9_])giveNoticeWords(?![A-Za-z0-9_])/, /giveNoticeWords\(to: content, from: InstallEnd\.notice\)/, "the notice's one line (giveNoticeWords(to: content, from: InstallEnd.notice))"],
  [/(?<![A-Za-z0-9_])UNNotificationRequest\s*\(/, /UNNotificationRequest\(identifier: ThisInstall\.notice, content: content, trigger: due\)/, 'one request, by the one name (UNNotificationRequest(identifier: ThisInstall.notice, content: content, trigger: due))'],
  [/(?<![A-Za-z0-9_])remove(?:All)?Delivered[A-Za-z]*/, /if end\?\.remindsIn\(ThisInstall\.clock\(\)\) != nil \{\s*notices\.removeDeliveredNotifications\(withIdentifiers: \[ThisInstall\.notice\]\)\s*\}/, "a notice already shown taken away only while this copy's own is still to come (if end?.remindsIn(ThisInstall.clock()) != nil { notices.removeDeliveredNotifications(withIdentifiers: [ThisInstall.notice]) })"],
];
/** Every literal it may hold: the profile's name, its ending, and the notice's own name. */
const THIS_INSTALL_WORDS = new Set(['embedded', 'mobileprovision', 'install.end']);
/** The names of VIEW_DEVICE and CLOCK_ZONE it may hold, each only inside a form above or as the type of that one value. */
const THIS_INSTALL_DEVICE = [...INSTALL_FORMS.slice(0, 4).map((one) => one[1]), /Locale\.HourCycle\.(?:zeroToTwentyThree|oneToTwentyFour)(?![A-Za-z0-9_])/];
/** The sentence iOS asks with, whole, on its one line of project.yml (R36). */
/** (c) The sentence iOS asks with when a person saves a shared card to their photos: to add, never to read (rule view.share). */
const PHOTO_SENTENCE = 'INFOPLIST_KEY_NSPhotoLibraryAddUsageDescription: "To save the card you share. Snowlight never sees your photos."';
const LOCATION_SENTENCE = 'INFOPLIST_KEY_NSLocationWhenInUseUsageDescription: "Snowlight finds the schools near you on your device. Your location is never sent."';

/**
 * (c) The kit's Net/ folder (route step 3). One file reads the phone's clocks and its zone, in
 * three forms only (rule device.clock); one file reads the four live files the app reads and
 * one the site's own files SnowlightCore names, and nothing else (rules net.*); no file there
 * logs anything (net.log), and each imports the modules named for it alone (net.import). None
 * lays anything out, so the rule of a length the
 * size of a screen (view.layout's numbers) is not read there; every other rule of a view is.
 */
const NET_DIR = 'ios/SnowlightKit/Sources/SnowlightKit/Net/';
const DEVICE_CLOCK = `${NET_DIR}DeviceClock.swift`;
/** (c) The one file that touches the disk (rule net.kept, below). */
const KEPT_FILES = `${NET_DIR}KeptFiles.swift`;
const LIVE_FETCHER = `${NET_DIR}LiveFetcher.swift`;
/** (c) Route step 11 (R36): the site's own files, read below its data folder; the loop that reads; the network's own word. */
const SITE_FETCHER = `${NET_DIR}SiteFetcher.swift`;
const LIVE_SCHOOL = `${NET_DIR}LiveSchool.swift`;
const PHONE_ONLINE = `${NET_DIR}PhoneOnline.swift`;
/** (c) The records of the schools besides the home school (lead ruling R39), read as the home school's is. */
const SCHOOL_RECORDS = `${NET_DIR}SchoolRecords.swift`;
/**
 * What each file of Net/ imports (rule net.import): Foundation alone, but for the five that
 * hand SnowlightCore's checked files on or hear the network, each with the modules named here
 * and no other. None imports a module that draws.
 */
const NET_IMPORTS = new Map([
  [LIVE_FETCHER, new Set(['Foundation', 'SnowlightCore'])],
  [KEPT_FILES, new Set(['Foundation', 'SnowlightCore'])],
  [`${NET_DIR}SharedPlace.swift`, new Set(['Foundation', 'SnowlightCore'])],
  [`${NET_DIR}NightFiles.swift`, new Set(['Foundation', 'SnowlightCore'])],
  [SITE_FETCHER, new Set(['Foundation', 'SnowlightCore'])],
  [LIVE_SCHOOL, new Set(['Combine', 'Foundation', 'SnowlightCore'])],
  [SCHOOL_RECORDS, new Set(['Foundation', 'SnowlightCore'])],
  [PHONE_ONLINE, new Set(['Foundation', 'Network'])],
  [`${NET_DIR}ServerFetcher.swift`, new Set(['Foundation', 'SnowlightCore'])],
]);
const NET_IMPORTS_OTHER = new Set(['Foundation']);
/**
 * (c) The one file that touches the disk (lead ruling R39), and how (rule net.kept): one folder, made
 * by SnowlightCore's name for it and left out of the backup; a copy read from it, a copy written whole
 * or not at all, and copies deleted, each by the name SnowlightCore gives it. What is written is a
 * `KeptCopy` alone, which only SnowlightCore makes, of a public file's own bytes: never a list of
 * schools, a place or a time of use. Only Net/LiveSchool.swift makes one of these (net.caller).
 */
/** What a view may not read that this file reads, in the forms below. */
const KEPT_READS = new Set(['the file system', 'a URL, whose parts are text']);
const FORM_KEPT_SUPPORT = /let\s+supports\s*:\s*\[\s*URL\s*\]\s*=\s*FileManager\s*\.\s*default\s*\.\s*urls\s*\(\s*for\s*:\s*\.\s*applicationSupportDirectory\s*,\s*in\s*:\s*\.\s*userDomainMask\s*\)/;
const FORM_KEPT_FOLDER = /private\s+nonisolated\s+static\s+func\s+folder\s*\(\s*_\s+place\s*:\s*Place\s*\)\s*->\s*URL\s*\?\s*\{\s*if\s+place\s*==\s*Place\s*\.\s*shared\s*\{\s*return\s+SharedPlace\s*\.\s*folder\s*\(\s*\)\s*\.\s*map\s*\{\s*KeptItem\s*\.\s*folder\s*\(\s*in\s*:\s*\$0\s*\)\s*\}\s*\}\s*let\s+supports/;
const FORM_KEPT_MADE = /FileManager\s*\.\s*default\s*\.\s*createDirectory\s*\(\s*at\s*:\s*folder\s*,\s*withIntermediateDirectories\s*:\s*true\s*\)/;
const FORM_KEPT_ERASED = /FileManager\s*\.\s*default\s*\.\s*removeItem\s*\(\s*at\s*:\s*item\s*\.\s*file\s*\(\s*in\s*:\s*folder\s*\)\s*\)/;
/** That folder listed, and in the same breath each file of it that is no copy deleted: a part of one, left by an app ended as it wrote. */
const FORM_KEPT_LISTED = /let\s+files\s*=\s*try\?\s*FileManager\s*\.\s*default\s*\.\s*contentsOfDirectory\s*\(\s*at\s*:\s*folder\s*,\s*includingPropertiesForKeys\s*:\s*nil\s*\)\s*else\s*\{\s*return\s*\[\s*\]\s*\}\s*var\s+items\s*:\s*\[\s*KeptItem\s*\]\s*=\s*\[\s*\]\s*for\s+file\s+in\s+files\s*\{\s*guard\s+let\s+item\s*=\s*KeptItem\s*\(\s*file\s*:\s*file\s*\)\s*else\s*\{\s*try\?\s*FileManager\s*\.\s*default\s*\.\s*removeItem\s*\(\s*at\s*:\s*file\s*\)\s*continue\s*\}/;
const FORM_KEPT_READ = /Data\s*\(\s*contentsOf\s*:\s*item\s*\.\s*file\s*\(\s*in\s*:\s*folder\s*\)\s*\)/;
const FORM_KEPT_WRITTEN = /copy\s*\.\s*sealed\s*\(\s*\)\s*\.\s*write\s*\(\s*to\s*:\s*copy\s*\.\s*item\s*\.\s*file\s*\(\s*in\s*:\s*folder\s*\)\s*,\s*options\s*:\s*\.\s*atomic\s*\)/;
const FORM_KEPT_UNBACKED = /var\s+values\s*=\s*URLResourceValues\s*\(\s*\)\s*values\s*\.\s*isExcludedFromBackup\s*=\s*true\s+try\s+folder\s*\.\s*setResourceValues\s*\(\s*values\s*\)/;
const KEPT_FORMS = [
  {
    name: /(?<![A-Za-z0-9_])FileManager(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_KEPT_SUPPORT, FORM_KEPT_MADE, FORM_KEPT_ERASED, FORM_KEPT_LISTED], count: [5, 5],
    what: 'the file system asked for five things: Application Support, its one folder made, that folder listed, each file of it that is no copy deleted, and a copy in it deleted by the name SnowlightCore gives it',
    breaks: [
      ['.applicationSupportDirectory', '.documentDirectory'],
      ['removeItem(at: item.file(in: folder))', 'removeItem(at: folder)'],
      ['guard let item = KeptItem(file: file) else {', 'guard let item = KeptItem(file: file), saved.count > 1 else {', 'a file of the folder deleted though it is a copy'],
      ['removeItem(at: file)', 'removeItem(at: folder)', 'the whole folder deleted for a file that is no copy'],
      ['contentsOfDirectory(at: folder,', 'contentsOfDirectory(at: support,', 'the files of another folder listed and deleted'],
      ['                try? FileManager.default.removeItem(at: file)\n', '', 'a part of a copy left where it is'],
      ['    private nonisolated static func taken(', '    private nonisolated static func size() -> Int {\n        (try? FileManager.default.subpathsOfDirectory(atPath: ""))?.count ?? 0\n    }\n    private nonisolated static func taken(', 'another folder read'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])URL(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_KEPT_SUPPORT, FORM_KEPT_FOLDER], count: [2, 2],
    what: 'no address made or taken: its folder is SnowlightCore\'s, in the app\'s own place or in the one shared with the widgets (private nonisolated static func folder(_ place: Place) -> URL?)',
    breaks: [
      ['    private nonisolated static func folder(_ place: Place) -> URL? {\n', '    private nonisolated static func folder(_ place: Place) -> URL? {\n        return URL(fileURLWithPath: NSTemporaryDirectory())\n'],
      ['SharedPlace.folder().map { KeptItem.folder(in: $0) }', 'SharedPlace.folder()', 'the copies beside the home school in the shared folder'],
      ['    func write(_ copy: KeptCopy) {\n', '    func write(_ copy: KeptCopy, to other: URL) {\n'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])(?:contentsOf|Data)(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_KEPT_READ], count: [2, 2],
    what: 'bytes only as a copy is read (Data(contentsOf: item.file(in: folder)))',
    breaks: [
      ['Data(contentsOf: item.file(in: folder))', 'Data(contentsOf: folder)'],
      ['    func write(_ copy: KeptCopy) {\n', '    func write(_ bytes: Data, for copy: KeptCopy) {\n'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])(?:write\s*\(\s*(?:to|toFile)|options)(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_KEPT_WRITTEN], count: [2, 2],
    what: 'one write, of a sealed copy, whole or not at all (copy.sealed().write(to: copy.item.file(in: folder), options: .atomic))',
    breaks: [
      ['options: .atomic', 'options: .withoutOverwriting'],
      ['try copy.sealed().write(', 'try DeviceClock.zone().write('],
      ['            try copy.sealed()', '            try saved.description.data(using: .utf8)?.write(to: copy.item.file(in: folder))\n            try copy.sealed()', 'the saved schools written beside the copy'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])(?:isExcludedFromBackup|URLResourceValues|setResourceValues)(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_KEPT_UNBACKED], count: [3, 3],
    what: "its folder left out of the phone's backup (var values = URLResourceValues(), values.isExcludedFromBackup = true, try folder.setResourceValues(values))",
    breaks: [['isExcludedFromBackup = true', 'isExcludedFromBackup = false']],
  },
];
const KEPT_NEVER = [
  [/(?<![A-Za-z0-9_])(?:DeviceClock|SchoolStore|PhoneLocation|CLLocation[A-Za-z]*)(?![A-Za-z0-9_])/, "the phone's clock, the list of schools or the place of the phone, none of which a copy holds", ['            try copy.sealed()', '            _ = DeviceClock.wall()\n            try copy.sealed()']],
  [/(?<![A-Za-z0-9_])(?:appendingPathComponent|appending|deletingLastPathComponent|JSONEncoder|PropertyListEncoder|NSKeyedArchiver)(?![A-Za-z0-9_])/, 'a name or a form of its own for what is kept (SnowlightCore gives both)', ['contentsOfDirectory(at: folder,', 'contentsOfDirectory(at: folder.deletingLastPathComponent(),']],
];
const FORM_KEPT_FILES_MADE = /phone\s*=\s*KeptFiles\s*\(\s*in\s*:\s*reader\s*==\s*LiveReader\s*\.\s*widget\s*\?\s*KeptFiles\s*\.\s*Place\s*\.\s*shared\s*:\s*KeptFiles\s*\.\s*Place\s*\.\s*own\s*\)/;
/** The one monitor Net/PhoneOnline.swift makes, and the two things it asks of a path (rule net.online). */
const FORM_MONITOR = /let\s+monitor\s*=\s*NWPathMonitor\s*\(\s*\)/;
const FORM_MONITOR_PATH = /monitor\s*\.\s*pathUpdateHandler\s*=\s*\{\s*path\s+in\s+continuation\s*\.\s*yield\s*\(\s*Word\s*\(\s*isOnline\s*:\s*path\s*\.\s*status\s*!=\s*\.\s*unsatisfied\s*,\s*isSaving\s*:\s*path\s*\.\s*isConstrained\s*\)\s*\)\s*\}/;
/** The three forms in which Net/DeviceClock.swift reads the device: the wall clock, the forward clock, the zone's name as bytes. */
const DEVICE_CLOCK_FORMS = [
  /Date\(\)\.timeIntervalSince1970(?![A-Za-z0-9_])/,
  /ProcessInfo\.processInfo\.systemUptime(?![A-Za-z0-9_])/,
  /TimeZone\.autoupdatingCurrent\.identifier\.utf8(?![A-Za-z0-9_])/,
];
/**
 * The two live roots the site's build names (.github/workflows/preview.yml, the defaults of
 * VITE_SNOWLIGHT_LIVE_ROOT and VITE_SNOWLIGHT_LIVE_FALLBACK), the three files the site's page reads
 * there (web/src/data/files.ts LIVE_PATHS) and the fourth and last the app does, a day's own
 * (PUBLISHED_PATHS.liveDay, which the site's second root serves by its own list too: status/shared/
 * live-proxy.ts). SnowlightCore's Files/LiveAddress.swift alone writes them, each once (rule
 * core.address), and rule net.site holds all six to the site's own files.
 */
const LIVE_ROOT = 'https://viaate.github.io/snowlight-live/v1/';
const LIVE_SECOND_ROOT = 'https://status.snowlightmap.com/api/live/v1/';
const LIVE_PATHS = ['live/closings.json', 'predictions/latest.json', 'live/season.json'];
/** Three the app alone reads: openings of schools, and the weather's two. The site's second root serves them by the list it has. */
const LIVE_APP_PATHS = ['live/opens.json', 'weather/now.json', 'weather/bus-hour.json'];
const LIVE_DAY_PATH = 'live/days/{id}.json';
/** The texts Files/LiveAddress.swift makes the five of, in this order: the day, and the part's number, each between two. */
/** A widget's: one of the parts the chances are cut into (web/src/data/open-address.ts `partPath` and PREDICTION_PARTS). */
const LIVE_PART_PATH = 'predictions/parts/{number}.json';
const LIVE_PARTS = 127;
/** What is known of the past, which a school's page alone asks for (PUBLISHED_PATHS.habits and .standing, one of LIVE_PARTS and one by its stamp). */
const LIVE_HABITS_PATH = 'predictions/habits/{id}.json';
const LIVE_STANDING_PATH = 'predictions/standing/{id}.json';
const LIVE_PATH_TEXTS = [...LIVE_PATHS, ...LIVE_APP_PATHS, ...LIVE_HABITS_PATH.split('{id}'), ...LIVE_STANDING_PATH.split('{id}'), ...LIVE_DAY_PATH.split('{id}'), ...LIVE_PART_PATH.split('{number}')];
/** Every literal Net/LiveFetcher.swift may hold: the headers it sets or reads, and its two values. */
const LIVE_FETCHER_WORDS = new Set(['User-Agent', 'Snowlight', 'Accept-Language', 'en', 'If-None-Match', 'ETag', 'Content-Type', 'Access-Control-Allow-Origin']);
/** The entries of the network list Net/LiveFetcher.swift may use: its session, its request. */
const LIVE_FETCHER_NETWORK = new Set(['URLSession', 'URLRequest']);
/** The one place Net/LiveFetcher.swift makes its configuration. */
const FORM_CONFIGURATION = /let\s+configuration\s*=\s*URLSessionConfiguration\s*\.\s*ephemeral(?![A-Za-z0-9_])/;
/** The one place Net/SiteFetcher.swift makes its session: with that configuration and the delegate that refuses every redirect. */
const FORM_SESSION = /session\s*=\s*URLSession\s*\(\s*configuration\s*:\s*configuration\s*,\s*delegate\s*:\s*NoRedirect\s*\(\s*\)\s*,\s*delegateQueue\s*:\s*nil\s*\)/;
/** The six settings of the configuration, each in its one form. */
const FORM_SETTINGS = [
  ['urlCache', 'nil', 'no URL cache'],
  ['requestCachePolicy', '.reloadIgnoringLocalCacheData', 'every request past any local copy'],
  ['httpCookieStorage', 'nil', 'no cookie store'],
  ['httpCookieAcceptPolicy', '.never', 'no cookie accepted'],
  ['httpShouldSetCookies', 'false', 'no cookie sent'],
  ['urlCredentialStorage', 'nil', 'no credential store'],
].map(([name, value, what]) => [
  name,
  value,
  what,
  new RegExp(`configuration\\s*\\.\\s*${name}\\s*=\\s*${value.replace('.', '\\.\\s*')}(?![A-Za-z0-9_])`),
]);
/** The one place it makes its request: past any local copy, with the caller's timeout. */
const FORM_REQUEST = /URLRequest\s*\(\s*url\s*:\s*address\s*,\s*cachePolicy\s*:\s*\.\s*reloadIgnoringLocalCacheData\s*,\s*timeoutInterval\s*:\s*seconds\s*\)/;
const FORM_COOKIES = /request\s*\.\s*httpShouldHandleCookies\s*=\s*false(?![A-Za-z0-9_])/;
const FORM_AGENT = /request\s*\.\s*setValue\s*\(\s*"Snowlight"\s*,\s*forHTTPHeaderField\s*:\s*"User-Agent"\s*\)/;
const FORM_LANGUAGE = /request\s*\.\s*setValue\s*\(\s*"en"\s*,\s*forHTTPHeaderField\s*:\s*"Accept-Language"\s*\)/;
/**
 * The held tag sent as If-None-Match, whole: the value sent is the `value` of the caller's own
 * tag (`held`), bound where it is sent, and nothing else is set there. The read's signature is
 * the one other place `held` is named (FORM_SIGNATURE), so the tag sent is the one the caller
 * handed in, never another value given that name or bound as the tag sent.
 */
const FORM_HELD = /if\s+let\s+tag\s*=\s*held\s*\{\s*request\s*\.\s*setValue\s*\(\s*tag\s*\.\s*value\s*,\s*forHTTPHeaderField\s*:\s*"If-None-Match"\s*\)\s*\}/;
/** Where the read takes the caller's tag: the parameter `held`, of the fetcher's own `Tag`, and optional. */
const FORM_SIGNATURE = /(?<![A-Za-z0-9_])tag\s+held\s*:\s*Tag\s*\?(?![A-Za-z0-9_?!])/;
/**
 * The fetcher's tag, whole: one field, the host's own text, that only this file may make or
 * read (`fileprivate`), and nothing else, so no other file can make a tag of its own or read
 * what one holds. With FORM_ANSWER_FILE, FORM_READING, FORM_BEGUN, FORM_SIGNATURE and FORM_TAG,
 * and FORM_TAG_KEPT, these are the seven places the file names `Tag` (TAG_WHAT). A tag is made of a
 * host's ETag, or of what the phone kept of one with its copy, which SnowlightCore read and checked
 * (`KeptBrought`, which only it makes): never of bytes a caller has.
 */
const FORM_TAG_TYPE = /struct\s+Tag\s*:\s*Equatable\s*,\s*Sendable\s*\{\s*fileprivate\s+let\s+value\s*:\s*String\s+fileprivate\s+init\s*\(\s*value\s*:\s*String\s*\)\s*\{\s*self\s*\.\s*value\s*=\s*value\s*\}\s*init\s*\?\s*\(\s*copy\s*:\s*KeptBrought\s*\)\s*\{\s*guard\s+let\s+kept\s*=\s*copy\s*\.\s*tag\s*,\s*let\s+text\s*=\s*String\s*\(\s*data\s*:\s*kept\s*,\s*encoding\s*:\s*\.\s*utf8\s*\)\s*else\s*\{\s*return\s+nil\s*\}\s*value\s*=\s*text\s*\}\s*\}/;
/**
 * The one way a tag's text leaves the fetcher's file (R39), whole: into the phone's own copy of the file
 * it is of, which SnowlightCore makes (`KeptCopy`), and which Net/KeptFiles.swift alone writes (net.kept).
 */
const FORM_TAG_KEPT = /static\s+func\s+copy\s*\(\s*of\s+body\s*:\s*Data\s*,\s*tag\s*:\s*Tag\s*\?\s*,\s*from\s+request\s*:\s*LiveRequest\s*,\s*by\s+run\s*:\s*RootedRun\s*,\s*at\s+now\s*:\s*LiveMoment\s*\)\s*->\s*KeptCopy\s*\?\s*\{\s*run\s*\.\s*copy\s*\(\s*of\s*:\s*body\s*,\s*tag\s*:\s*tag\s*\.\s*map\s*\{\s*Data\s*\(\s*\$0\s*\.\s*value\s*\.\s*utf8\s*\)\s*\}\s*,\s*from\s*:\s*request\s*,\s*at\s*:\s*now\s*\)\s*\}/;
/** The tag handed back with a file the host sent. */
const FORM_ANSWER_FILE = /case\s+file\s*\(\s*Data\s*,\s*Tag\s*\?\s*\)/;
/** What came of a read so far, whole: who listens, the status, the tag the host gave the file and the body. */
const FORM_READING = /private\s+struct\s+Reading\s*\{\s*let\s+parts\s*:\s*AsyncStream\s*<\s*LiveFetcher\s*\.\s*Part\s*>\s*\.\s*Continuation\s+var\s+status\s*:\s*Int\s*=\s*0\s+var\s+tag\s*:\s*LiveFetcher\s*\.\s*Tag\s*\?\s+var\s+body\s*=\s*Data\s*\(\s*\)\s*\}/;
/** Where the listener keeps it: the beginning of the answer, by the task's number. */
const FORM_BEGUN = /private\s+func\s+begun\s*\(\s*_\s+number\s*:\s*Int\s*,\s*status\s*:\s*Int\s*,\s*tag\s*:\s*LiveFetcher\s*\.\s*Tag\s*\?\s*\)/;
/** The one tag it makes: from the ETag the host sent. */
const FORM_TAG = /answer\s*\.\s*value\s*\(\s*forHTTPHeaderField\s*:\s*"ETag"\s*\)\s*\.\s*map\s*\{\s*LiveFetcher\s*\.\s*Tag\s*\(\s*value\s*:\s*\$0\s*\)\s*\}/;
/** The live fetcher's session: with that configuration and its listener as the delegate. */
const FORM_LIVE_SESSION = /session\s*=\s*URLSession\s*\(\s*configuration\s*:\s*configuration\s*,\s*delegate\s*:\s*listener\s*,\s*delegateQueue\s*:\s*nil\s*\)/;
const FORM_LISTENER_MADE = /let\s+listener\s*=\s*Listener\s*\(\s*\)/;
const FORM_LISTENER_KEPT = /private\s+let\s+listener\s*:\s*Listener(?![A-Za-z0-9_?!])/;
const FORM_LISTENER_USED = /let\s+listener\s*:\s*Listener\s*=\s*self\s*\.\s*listener(?![A-Za-z0-9_])/;
const FORM_LISTENER_ANSWER = /Listener\s*\.\s*answer\s*\(\s*reading\s*\)/;
const FORM_LISTENER_TYPE = /private\s+final\s+class\s+Listener\s*:\s*NSObject\s*,\s*URLSessionDataDelegate\s*,\s*@unchecked\s+Sendable\s*\{/;
/** Its one request: the request as it was set, through the session, a task of plain data. */
const FORM_LIVE_READ = /let\s+reading\s*:\s*URLSessionDataTask\s*=\s*session\s*\.\s*dataTask\s*\(\s*with\s*:\s*asked\s*\)(?!\s*[{.(?!])/;
/** The listener's four methods: an answer begun, its bytes, its end, and a redirect, whole, refused. */
const FORM_HEARS_BEGIN = /func\s+urlSession\s*\(\s*_\s+session\s*:\s*URLSession\s*,\s*dataTask\s*:\s*URLSessionDataTask\s*,\s*didReceive\s+response\s*:\s*URLResponse\s*,\s*completionHandler\s*:\s*@escaping\s+@Sendable\s*\(\s*URLSession\s*\.\s*ResponseDisposition\s*\)\s*->\s*Void\s*\)/;
const FORM_HEARS_DATA = /func\s+urlSession\s*\(\s*_\s+session\s*:\s*URLSession\s*,\s*dataTask\s*:\s*URLSessionDataTask\s*,\s*didReceive\s+data\s*:\s*Data\s*\)/;
const FORM_HEARS_END = /func\s+urlSession\s*\(\s*_\s+session\s*:\s*URLSession\s*,\s*task\s*:\s*URLSessionTask\s*,\s*didCompleteWithError\s+error\s*:\s*\(\s*any\s+Error\s*\)\s*\?\s*\)/;
const FORM_REFUSES = /func\s+urlSession\s*\(\s*_\s+session\s*:\s*URLSession\s*,\s*task\s*:\s*URLSessionTask\s*,\s*willPerformHTTPRedirection\s+response\s*:\s*HTTPURLResponse\s*,\s*newRequest\s+request\s*:\s*URLRequest\s*,\s*completionHandler\s*:\s*@escaping\s+@Sendable\s*\(\s*URLRequest\s*\?\s*\)\s*->\s*Void\s*\)\s*\{\s*completionHandler\s*\(\s*nil\s*\)\s*\}/;
const FORM_TAKES_BODY = /completionHandler\s*\(\s*\.\s*allow\s*\)/;
/** The address of a read: the one SnowlightCore made (a `LiveAddress`'s, a `SiteFileName`'s), and nothing else. */
const FORM_FILE_ADDRESS = /let\s+address\s*=\s*file\s*\.\s*address(?![A-Za-z0-9_]|\s*[.([?!])/;
/** The one read: the request as it was set, through the session. */
const FORM_ASKED = /let\s+asked\s*=\s*request(?![A-Za-z0-9_])/;
const FORM_READ = /session\s*\.\s*data\s*\(\s*for\s*:\s*asked\s*\)/;
/** The session's delegate, whole: it refuses every redirect and does nothing else. */
const FORM_DELEGATE = /private\s+final\s+class\s+NoRedirect\s*:\s*NSObject\s*,\s*URLSessionTaskDelegate\s*\{\s*func\s+urlSession\s*\(\s*_\s+session\s*:\s*URLSession\s*,\s*task\s*:\s*URLSessionTask\s*,\s*willPerformHTTPRedirection\s+response\s*:\s*HTTPURLResponse\s*,\s*newRequest\s+request\s*:\s*URLRequest\s*,\s*completionHandler\s*:\s*@escaping\s+@Sendable\s*\(\s*URLRequest\s*\?\s*\)\s*->\s*Void\s*\)\s*\{\s*completionHandler\s*\(\s*nil\s*\)\s*\}\s*\}/;
/** What the entry for `Tag` says (rule net.fetch). */
const TAG_WHAT = "the fetcher's own tag, whole (struct Tag: Equatable, Sendable { fileprivate let value: String fileprivate init(value: String) { ... } init?(copy: KeptBrought) { ... } }), named only there, in the one function that puts it in the phone's own copy of its file (static func copy(of body: Data, tag: Tag?, from request: LiveRequest, by run: RootedRun, at now: LiveMoment) -> KeptCopy?), in the answer's file (case file(Data, Tag?)), in what came of a read (private struct Reading { let parts: ... var status: Int = 0 var tag: LiveFetcher.Tag? var body = Data() }), where the listener keeps it (private func begun(_ number: Int, status: Int, tag: LiveFetcher.Tag?)), where the read takes it (tag held: Tag?) and where it is made from the ETag";
/** What the entry for `held` says (rule net.fetch), which the samples of the tag's binding name. */
const HELD_WHAT = "the caller's tag named only where the read takes it (tag held: Tag?) and where it is sent, whole (if let tag = held { request.setValue(tag.value, forHTTPHeaderField: \"If-None-Match\") })";
/**
 * What both fetchers of Net/ write, and how (rule net.fetch; each adds its own below): the request that goes is the
 * one it sets, through the session it sets. Each entry is a name, read in the code (`code`:
 * outside comments and strings; `text`: with the strings, outside comments), the forms in
 * which alone it may be named, how many times it is named (least and most), and a change to
 * the clean sample that the entry alone refuses, which the self-test plants. A setting named
 * twice could undo the first, and one named in another form could say something else, so each
 * is named once, in its one form.
 */
const FETCHER_FORMS = [
  {
    name: /(?<![A-Za-z0-9_])URLSessionConfiguration(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_CONFIGURATION], count: [1, 1],
    what: 'one configuration, an ephemeral one (let configuration = URLSessionConfiguration.ephemeral)',
    breaks: [['URLSessionConfiguration.ephemeral', 'URLSessionConfiguration.default']],
  },
  {
    name: /(?<![A-Za-z0-9_])configuration(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_CONFIGURATION, ...FORM_SETTINGS.map((setting) => setting[3]), FORM_SESSION, FORM_LIVE_SESSION], count: [1, Infinity],
    what: 'the configuration named only where it is made, in its six settings and where the session is made',
    breaks: [
      ['        configuration.urlCredentialStorage = nil\n', '        configuration.urlCredentialStorage = nil\n        configuration.protocolClasses = []\n'],
      ['        configuration.urlCredentialStorage = nil\n', '        configuration.urlCredentialStorage = nil\n        let other = configuration\n        other.timeoutIntervalForRequest = 20\n'],
    ],
  },
  ...FORM_SETTINGS.map(([name, value, what, form]) => ({
    name: new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`), read: 'code', forms: [form], count: [1, 1],
    what: `${what}, set once (configuration.${name} = ${value})`,
    breaks: [
      [`        configuration.${name} = ${value}\n`, ''],
      // Named twice in its one form: only the count's upper bound refuses it.
      [`        configuration.${name} = ${value}\n`, `        configuration.${name} = ${value}\n        configuration.${name} = ${value}\n`, `configuration.${name} = ${value} set twice`],
    ],
  })),
  {
    name: /(?<![A-Za-z0-9_])URLRequest\s*(?:\.\s*init\s*)?\(/, read: 'code', forms: [FORM_REQUEST], count: [1, 1],
    what: 'one request, past any local copy (URLRequest(url: address, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: seconds))',
    breaks: [['cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval', 'cachePolicy: .returnCacheDataElseLoad, timeoutInterval']],
  },
  {
    name: /(?<![A-Za-z0-9_])cachePolicy(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_REQUEST], count: [1, 1],
    what: "the request's cache policy set once, where the request is made",
    breaks: [['        request.httpShouldHandleCookies = false\n', '        request.httpShouldHandleCookies = false\n        request.cachePolicy = .returnCacheDataDontLoad\n']],
  },
  {
    name: /(?<![A-Za-z0-9_])httpShouldHandleCookies(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_COOKIES], count: [1, 1],
    what: 'no cookie sent with the request, set once (request.httpShouldHandleCookies = false)',
    breaks: [['request.httpShouldHandleCookies = false', 'request.httpShouldHandleCookies = true']],
  },
  {
    name: /"User-Agent"/, read: 'text', forms: [FORM_AGENT], count: [1, 1],
    what: 'its own User-Agent in place of the system\'s, set once (request.setValue("Snowlight", forHTTPHeaderField: "User-Agent"))',
    breaks: [['        request.setValue("Snowlight", forHTTPHeaderField: "User-Agent")\n', '']],
  },
  {
    name: /"Accept-Language"/, read: 'text', forms: [FORM_LANGUAGE], count: [1, 1],
    what: 'its own Accept-Language in place of the phone\'s languages, set once (request.setValue("en", forHTTPHeaderField: "Accept-Language"))',
    breaks: [['        request.setValue("en", forHTTPHeaderField: "Accept-Language")\n', '']],
  },
];
/** Net/LiveFetcher.swift's own: its session with a listener that hears each answer begin, the caller's tag, and one request a read. */
const LIVE_FETCHER_FORMS = [
  ...FETCHER_FORMS,
  {
    name: /(?<![A-Za-z0-9_])setValue\s*\(/, read: 'code', forms: [FORM_AGENT, FORM_LANGUAGE, FORM_HELD], count: [2, 3],
    what: 'a header set only as its own User-Agent, its own Accept-Language and the held tag as If-None-Match',
    breaks: [['        request.setValue("Snowlight", forHTTPHeaderField: "User-Agent")\n', '        request.setValue("Snowlight", forHTTPHeaderField: "User-Agent")\n        request.setValue(nil, forHTTPHeaderField: "User-Agent")\n']],
  },
  {
    name: /"If-None-Match"/, read: 'text', forms: [FORM_HELD], count: [0, 1],
    what: 'the tag of the file the caller holds as If-None-Match, and nothing else there (if let tag = held { request.setValue(tag.value, forHTTPHeaderField: "If-None-Match") })',
    breaks: [['request.setValue(tag.value, forHTTPHeaderField: "If-None-Match")', 'request.setValue(DeviceClock.zone().base64EncodedString(), forHTTPHeaderField: "If-None-Match")']],
  },
  {
    name: /(?<![A-Za-z0-9_])held(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_SIGNATURE, FORM_HELD], count: [2, 2],
    what: HELD_WHAT,
    breaks: [
      ['        if let tag = held {\n', '        if let tag = Optional(held) {\n'],
      ['        if let tag = held {\n', '        if let tag = held, held != nil {\n'],
      ['tag held: Tag?)', 'tag held: Tag!)'],
    ],
  },
  {
    // The tag the caller hands back is a value only this file can make or read: a tag with
    // its text open to other files, or with anything else in it, would let a caller send its
    // own bytes as If-None-Match (README rule 5).
    name: /(?<![A-Za-z0-9_])Tag(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_TAG_TYPE, FORM_ANSWER_FILE, FORM_READING, FORM_BEGUN, FORM_SIGNATURE, FORM_TAG, FORM_TAG_KEPT], count: [7, 7],
    what: TAG_WHAT,
    breaks: [
      ['        fileprivate let value: String\n', '        let value: String\n', "the tag's value open to the module (fileprivate dropped)"],
      ['        fileprivate let value: String\n', '        public let value: String\n', "the tag's value made public"],
      // A conformance more: Decodable would make a tag from any bytes a caller decodes.
      ['    struct Tag: Equatable, Sendable {\n', '    struct Tag: Equatable, Sendable, Decodable {\n', 'struct Tag: Equatable, Sendable, Decodable {'],
      ['        fileprivate let value: String\n', '        fileprivate let value: String\n        var school = Data()\n        init(school: Data) {\n            value = school.base64EncodedString()\n            self.school = school\n        }\n', 'a second stored member in the tag, with an init of its own'],
      ['        fileprivate let value: String\n', '        fileprivate let value: String\n        var sent: String { value }\n', "a computed member that hands the tag's text out"],
      // The tag's own way in and out of the phone's copies (R39), and what it is not.
      ['        fileprivate init(value: String) {\n', '        init(value: String) {\n', 'the init that takes any text open to the module'],
      ['        init?(copy: KeptBrought) {\n            guard let kept = copy.tag,', '        init?(copy: Data) {\n            guard let kept = Optional(copy),', "a tag made of a caller's own bytes"],
      ['            value = text\n', '            value = text + DeviceClock.zone().base64EncodedString()\n', 'a kept tag with more put to it'],
      ['tag: Tag?, from request: LiveRequest, by run: RootedRun, at now: LiveMoment) -> KeptCopy? {\n        run.copy(', 'tag: Tag?, from request: LiveRequest, by run: RootedRun, at now: LiveMoment) -> Data? {\n        tag.map { Data($0.value.utf8) }\n    }\n    static func other() -> KeptCopy? {\n        run.copy(', "the tag's text handed out as bytes"],
      ['        let asked = request\n', '        let make = Tag.init\n        let asked = request\n', "the tag's init named as a function"],
      ['        var tag: LiveFetcher.Tag?\n', '        var tag: LiveFetcher.Tag?\n        var school = Data()\n', 'a second thing kept beside the tag a host sent'],
      // Named once less: only the count's lower bound refuses it.
      ['        case file(Data, Tag?)\n', '        case file(Data, String?)\n', "the answer's tag handed back as text"],
      // Named once more, in its own form: only the count's upper bound refuses it.
      ['actor LiveFetcher {\n', 'enum Other {\n    struct Tag: Equatable, Sendable {\n        fileprivate let value: String\n    }\n}\nactor LiveFetcher {\n', 'a second struct Tag, whole'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])Tag\s*(?:\.\s*init\s*)?\(|"ETag"/, read: 'text', forms: [FORM_TAG], count: [2, 2],
    what: 'a tag made only from the ETag the host sent (answer.value(forHTTPHeaderField: "ETag").map { LiveFetcher.Tag(value: $0) })',
    breaks: [['        if let tag = held {\n', '        let made = Tag(value: tagOf(DeviceClock.zone()))\n        if let tag = held ?? made {\n']],
  },
  {
    name: /(?<![A-Za-z0-9_])URLSession\s*(?:\.\s*init\s*)?\(/, read: 'code', forms: [FORM_LIVE_SESSION], count: [1, 1],
    what: 'one session, made with that configuration and the listener that refuses every redirect (session = URLSession(configuration: configuration, delegate: listener, delegateQueue: nil))',
    breaks: [
      ['URLSession(configuration: configuration, delegate: listener, delegateQueue: nil)', 'URLSession(configuration: configuration)'],
      ['URLSession(configuration: configuration, delegate: listener, delegateQueue: nil)', 'URLSession(configuration: .default, delegate: listener, delegateQueue: nil)'],
      ['session.dataTask(with: asked)', 'URLSession(configuration: configuration).dataTask(with: asked)'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])address(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_FILE_ADDRESS, FORM_REQUEST], count: [3, 3],
    what: "the address of a read, a live file's own (let address = file.address) and named only where the request is made",
    breaks: [
      ['let address = file.address', 'let address = file.address.deletingLastPathComponent()'],
      ['        let asked = request\n', '        request.url = other.address\n        let asked = request\n'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])asked(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_ASKED, FORM_LIVE_READ], count: [2, 2],
    what: 'the request sent as it was set (let asked = request, then session.dataTask(with: asked))',
    breaks: [['        let asked = request\n', '        var asked = request\n        asked.addValue(tag.value, forHTTPHeaderField: "If-None-Match")\n']],
  },
  {
    // The method by its name, called or not, and the session's other of that kind (dataTaskPublisher).
    name: /\.\s*dataTask[A-Za-z0-9_]*/, read: 'code', forms: [FORM_LIVE_READ], count: [1, 1],
    what: 'one read, through the session, of the request as it was set (let reading: URLSessionDataTask = session.dataTask(with: asked))',
    breaks: [
      ['session.dataTask(with: asked)', 'session.dataTask(with: asked.url!)'],
      ['session.dataTask(with: asked)', 'session.dataTask(with: asked) { _, _, _ in }'],
      ['        let reading: URLSessionDataTask = session.dataTask(with: asked)\n', '        let reading: URLSessionDataTask = session.dataTask(with: asked)\n        session.dataTask(with: asked).resume()\n', 'a second request made of one read'],
      ['        let asked = request\n', '        let asked = request\n        let make: (URLRequest) -> URLSessionDataTask = session.dataTask\n', 'the method that makes a request handed on by its name'],
      ['        let asked = request\n', '        let asked = request\n        let other = session.dataTaskPublisher(for: request)\n', "a publisher's request beside the read"],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])Listener(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_LISTENER_MADE, FORM_LISTENER_KEPT, FORM_LISTENER_USED, FORM_LISTENER_ANSWER, FORM_LISTENER_TYPE], count: [5, 5],
    what: "the session's delegate, made once with the session (let listener = Listener()) and named only there, where it is kept, where a read listens and in its own type",
    breaks: [
      ['private final class Listener: NSObject, URLSessionDataDelegate, @unchecked Sendable {', 'private final class Listener: NSObject, URLSessionDataDelegate, URLSessionDownloadDelegate, @unchecked Sendable {'],
      ['        let listener = Listener()\n', '        let listener = Listener()\n        let other = Listener()\n'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])willPerformHTTPRedirection(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_REFUSES], count: [1, 1],
    what: 'every redirect refused, in a method that does nothing else (willPerformHTTPRedirection, { completionHandler(nil) })',
    breaks: [
      ['completionHandler(nil)', 'completionHandler(request)'],
      ['        completionHandler(nil)\n', '        begun(task.taskIdentifier)\n        completionHandler(nil)\n'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])completionHandler\s*\(/, read: 'code', forms: [FORM_REFUSES, FORM_TAKES_BODY], count: [2, 2],
    what: 'two answers to the session: no redirect (completionHandler(nil)) and the body as plain data (completionHandler(.allow))',
    breaks: [['completionHandler(.allow)', 'completionHandler(.becomeDownload)']],
  },
  {
    name: /(?<![A-Za-z0-9_])func\s+urlSession\s*\(/, read: 'code', forms: [FORM_HEARS_BEGIN, FORM_HEARS_DATA, FORM_HEARS_END, FORM_REFUSES], count: [4, 4],
    what: "the delegate's four methods: an answer begun, its bytes, its end, and the refusal of every redirect",
    breaks: [
      ['    private let lock = NSLock()\n', '    private let lock = NSLock()\n    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge) async -> (URLSession.AuthChallengeDisposition, Int?) {\n        (.performDefaultHandling, nil)\n    }\n'],
      ['actor LiveFetcher {\n', 'actor LiveFetcher {\n    func urlSession(_ session: URLSession) -> Int {\n        0\n    }\n'],
    ],
  },
];
/** What neither fetcher may ever name (rule net.fetch); each with a change that plants it in the clean sample. */
const FETCHER_NEVER = [
  [/(?<![A-Za-z0-9_])httpMethod(?![A-Za-z0-9_])/, 'a method named (every read is the request\'s own GET)', ['        request.httpShouldHandleCookies = false\n', '        request.httpShouldHandleCookies = false\n        request.httpMethod = "POST"\n']],
  [/(?<![A-Za-z0-9_])httpBody(?:Stream)?(?![A-Za-z0-9_])/, 'a body (a read sends none)', ['        request.httpShouldHandleCookies = false\n', '        request.httpShouldHandleCookies = false\n        request.httpBody = Data()\n']],
  [/URLSessionConfiguration\s*\.\s*(?:default|background)(?![A-Za-z0-9_])/, 'a configuration that keeps what it reads', ['URLSessionConfiguration.ephemeral', 'URLSessionConfiguration.default']],
  [/(?<![A-Za-z0-9_])(?:httpAdditionalHeaders|allHTTPHeaderFields|addValue)(?![A-Za-z0-9_])/, 'a header set other than one by one, by name', ['        configuration.urlCredentialStorage = nil\n', '        configuration.urlCredentialStorage = nil\n        configuration.httpAdditionalHeaders = [:]\n']],
  [/(?<![A-Za-z0-9_])(?:HTTPCookie|HTTPCookieStorage|URLCredential|URLCredentialStorage|URLCache)(?![A-Za-z0-9_])/, 'a cookie, a credential or a cache named', ['configuration.httpCookieStorage = nil', 'configuration.httpCookieStorage = HTTPCookieStorage()']],
  [/\.\s*init\s*\(/, 'a value made by .init (each is made by its own name, in its one form)', ['        let asked = request\n', '        let other: URLSession = .init(configuration: .default)\n        let asked = request\n']],
  [/(?<![A-Za-z0-9_])DeviceClock(?![A-Za-z0-9_])/, "the phone's clocks or zone (Net/DeviceClock.swift), which no read may carry", ['        let asked = request\n', '        let asked = request\n        _ = DeviceClock.zone()\n']],
];
const ADDRESS_MADE = [/(?<![A-Za-z0-9_])(?:appendingPathComponent|appendingPathExtension|appending|deletingLastPathComponent|deletingPathExtension|URLComponents|URLQueryItem|fileURLWithPath|NSURL|CFURL|URL)(?![A-Za-z0-9_])/, 'an address made or changed here (SnowlightCore makes each)', ['        let asked = request\n', '        let other = URL(fileURLWithPath: "/")\n        let asked = request\n']];
const LIVE_FETCHER_NEVER = [
  ...FETCHER_NEVER,
  ADDRESS_MADE,
  [/(?<![A-Za-z0-9_])(?:upload|download|stream|webSocket)Task(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])(?:data|upload|download|bytes)\s*\(|(?<![A-Za-z0-9_])(?:becomeDownload|becomeStream)(?![A-Za-z0-9_])/, 'another kind of task than a read of data', ['session.dataTask(with: asked)', 'session.downloadTask(with: asked)']],
  [/\.\s*delegate(?![A-Za-z0-9_])/, "a delegate of the read's own (the session's listener hears every read)", ['            reading.resume()\n', '            reading.delegate = other\n            reading.resume()\n']],
  [/(?<![A-Za-z0-9_])shared(?![A-Za-z0-9_])/, 'a shared session, cache or store (each keeps what it is handed)', ['session.dataTask(with: asked)', 'URLSession.shared.dataTask(with: asked)']],
  [/(?<![A-Za-z0-9_])contentsOf(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])(?:InputStream|OutputStream|Stream)(?![A-Za-z0-9_])/, 'a read past the session (a file or a stream read by its address)', ['        let asked = request\n', '        _ = try? Data(contentsOf: address)\n        let asked = request\n']],
  [/(?<![A-Za-z0-9_])(?:LiveFetcher|Self)\s*\(/, 'the fetcher made in its own file (only its caller, Net/LiveSchool.swift, makes one: net.caller)', ['    }\n}\nprivate final class Listener', '    }\n}\nlet reader = LiveFetcher()\nprivate final class Listener', 'let reader = LiveFetcher()']],
  [/(?<![A-Za-z0-9_])extension\s+(?:[A-Za-z_][A-Za-z0-9_]*\s*\.\s*)*Tag(?![A-Za-z0-9_])/, 'an extension of the tag (it holds the host\'s text and nothing else, and only the read makes one)', ['actor LiveFetcher {\n', 'extension LiveFetcher.Tag {\n    init(school: Data) {\n        self.init(value: school.base64EncodedString())\n    }\n}\nactor LiveFetcher {\n', 'extension LiveFetcher.Tag']],
  [/(?<![A-Za-z0-9_])(?:enum|class|actor|protocol|typealias|associatedtype)\s+Tag(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])(?:func|init|subscript|struct|enum|class|actor|typealias|protocol)(?![A-Za-z0-9_])[^{(=\n]*?<[^<>{}]*(?<![A-Za-z0-9_])Tag(?![A-Za-z0-9_])[^<>{}]*>/, "another type, alias or generic parameter named Tag (the tag is the fetcher's own struct)", ['    func read(_ file', '    func read<Tag: Sendable>(_ file', 'a generic parameter named Tag']],
];
/**
 * (c) Net/SiteFetcher.swift (route step 11): the forms both fetchers share, a session whose
 * delegate refuses every redirect and does nothing else, no tag, and the address of every read a
 * `SiteFileName`'s, which only SnowlightCore's Files/SiteFiles.swift makes, below the site's data
 * folder (rule core.address). So it writes no address and makes no URL, and its headers are the
 * two of the live fetcher's own.
 */
const SITE_FETCHER_WORDS = new Set(['User-Agent', 'Snowlight', 'Accept-Language', 'en']);
const SITE_FETCHER_NETWORK = new Set(['URLSession', 'URLRequest']);
const SITE_FETCHER_FORMS = [
  ...FETCHER_FORMS,
  {
    name: /(?<![A-Za-z0-9_])URLSession\s*(?:\.\s*init\s*)?\(/, read: 'code', forms: [FORM_SESSION], count: [1, 1],
    what: 'one session, made with that configuration and the delegate that refuses every redirect (session = URLSession(configuration: configuration, delegate: NoRedirect(), delegateQueue: nil))',
    breaks: [
      ['URLSession(configuration: configuration, delegate: NoRedirect(), delegateQueue: nil)', 'URLSession(configuration: configuration)'],
      ['URLSession(configuration: configuration, delegate: NoRedirect(), delegateQueue: nil)', 'URLSession(configuration: .default, delegate: NoRedirect(), delegateQueue: nil)'],
      ['        let session = self.session\n', '        let session = URLSession(configuration: configuration)\n'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])asked(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_ASKED, FORM_READ], count: [2, 2],
    what: 'the request sent as it was set (let asked = request, then session.data(for: asked))',
    breaks: [['        let asked = request\n', '        var asked = request\n        asked.addValue(tag.value, forHTTPHeaderField: "If-None-Match")\n']],
  },
  {
    name: /(?<![A-Za-z0-9_])data\s*\(/, read: 'code', forms: [FORM_READ], count: [1, 1],
    what: 'one read, through the session, of the request as it was set (session.data(for: asked))',
    breaks: [
      ['try? await session.data(for: asked)', 'try? await session.data(from: asked.url!)'],
      ['try? await session.data(for: asked)', 'try? await session.data(for: asked, delegate: nil)'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])NoRedirect(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_SESSION, FORM_DELEGATE], count: [2, 2],
    what: "the session's delegate, which refuses every redirect and does nothing else (private final class NoRedirect: NSObject, URLSessionTaskDelegate, whose one method is willPerformHTTPRedirection's, { completionHandler(nil) })",
    breaks: [
      ['completionHandler(nil)', 'completionHandler(request)'],
      ['        completionHandler(nil)\n    }\n', '        completionHandler(nil)\n    }\n    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge) async -> (URLSession.AuthChallengeDisposition, Int?) {\n        (.performDefaultHandling, nil)\n    }\n'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])func\s+urlSession\s*\(/, read: 'code', forms: [FORM_DELEGATE], count: [1, 1],
    what: "one delegate method, the delegate's refusal of every redirect",
    breaks: [['actor LiveFetcher {\n', 'actor LiveFetcher {\n    func urlSession(_ session: URLSession) -> Int {\n        0\n    }\n']],
  },
  {
    name: /(?<![A-Za-z0-9_])setValue\s*\(/, read: 'code', forms: [FORM_AGENT, FORM_LANGUAGE], count: [2, 2],
    what: 'a header set only as its own User-Agent and its own Accept-Language',
    breaks: [['        let asked = request\n', '        request.setValue(nil, forHTTPHeaderField: "User-Agent")\n        let asked = request\n']],
  },
  {
    name: /(?<![A-Za-z0-9_])address(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_FILE_ADDRESS, FORM_REQUEST], count: [3, 3],
    what: "the address of a read, a site file's own (let address = file.address) and named only where the request is made",
    breaks: [
      ['let address = file.address', 'let address = file.address.deletingLastPathComponent()'],
      ['        let asked = request\n', '        request.url = other.address\n        let asked = request\n'],
    ],
  },
];
const SITE_FETCHER_NEVER = [
  ...FETCHER_NEVER,
  ADDRESS_MADE,
  [/(?<![A-Za-z0-9_])(?:data|upload|download|stream|webSocket)Task(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])(?:upload|download|bytes)\s*\(/, 'another kind of task than a read of data', ['try? await session.data(for: asked)', 'try? await session.download(for: asked)']],
  [/(?<![A-Za-z0-9_])shared(?![A-Za-z0-9_])/, 'a shared session, cache or store (each keeps what it is handed)', ['        let session = self.session\n', '        let session = URLSession.shared\n']],
  [/(?<![A-Za-z0-9_])contentsOf(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])(?:InputStream|OutputStream|Stream)(?![A-Za-z0-9_])/, 'a read past the session (a file or a stream read by its address)', ['try? await session.data(for: asked)', 'try? (Data(contentsOf: file.address), HTTPURLResponse())']],
  [/(?<![A-Za-z0-9_])(?:SiteFetcher|Self)\s*\(/, 'the fetcher made in its own file (the root view makes the one: net.caller)', ['private final class NoRedirect', 'let reader = SiteFetcher()\nprivate final class NoRedirect']],
];
/**
 * (c) Who may read (rule net.caller; route step 11, LR-17, R36). The live fetcher is named in
 * its own file and in Net/LiveSchool.swift, which makes the one there is. The site's fetcher and
 * the live school are made in the root view, once each, and the live school is shown a school
 * only there, in one form, which hands it none on a launch of the picture tour or a UI test
 * (`readsLive`, itself written in one form); and so is the country's map with no school (R36f), whose
 * two files it then reads, in one form of the same kind. The records of the other schools
 * (Net/SchoolRecords.swift; R39) are read through one object, which the map feed makes and starts, once
 * each, and no other file names: the feed itself is started on no launch of the tour (rule map.host). The
 * debug tour names none of the four, nor the network's word (Net/PhoneOnline.swift), so no picture's launch
 * makes a request.
 */
const LIVE_FETCHER_NAME = /(?<![A-Za-z0-9_])LiveFetcher(?![A-Za-z0-9_])/;
const READERS_NAME = /(?<![A-Za-z0-9_])(?:LiveFetcher|SiteFetcher|LiveSchool|SchoolRecords|PhoneOnline|KeptFiles)(?![A-Za-z0-9_])/;
const RECORDS_NAME = /(?<![A-Za-z0-9_])SchoolRecords(?![A-Za-z0-9_])/;
const FORM_RECORDS_MADE = /private\s+let\s+records\s*=\s*SchoolRecords\s*\(\s*\)/;
const FORM_RECORDS_START = /records\s*\.\s*start\s*\(\s*site\s*:\s*site\s*\)/;
const FORM_LIVE_MADE = /private\s+let\s+live\s*=\s*LiveFetcher\s*\(\s*\)/;
const FORM_LIVE_SHOW = /live\s*\.\s*show\s*\(\s*RootView\s*\.\s*readsLive\s*\?\s*schools\s*\.\s*chosen\s*\.\s*home\s*:\s*nil\s*\)/;
/** With no school picked the live files are read for two things alone. */
const FORM_READS_COUNTRY = /private\s+var\s+readsCountry\s*:\s*Bool\s*\{\s*seesCountry\s*\|\|\s*\(\s*schools\.chosen\.hasNone\s*&&\s*\(\s*opensLink\s*\|\|\s*!showsPick\s*\)\s*\)\s*\}/;
const FORM_LIVE_COUNTRY = /live\s*\.\s*country\s*\(\s*RootView\s*\.\s*readsLive\s*&&\s*readsCountry\s*,\s*page\s*:\s*opensPage\s*\)/;
const FORM_READS_LIVE = /private\s+static\s+var\s+readsLive\s*:\s*Bool\s*\{\s*#if\s+DEBUG\s+return\s+TourPlan\s*\.\s*ofThisLaunch\s*==\s*nil\s+#else\s+return\s+true\s+#endif\s*\}/;
/** What no file of Net/ may do: write anything anywhere (rule net.log). */
const NET_LOG = [
  [/(?<![A-Za-z0-9_.])(?:print|debugPrint|dump|NSLog|os_log|fputs|fprintf|puts|syslog)\s*\(/, 'a print or a log'],
  [/(?<![A-Za-z0-9_])(?:Logger|OSLog|OSSignposter|FileHandle|standardError|standardOutput|stderr|stdout)(?![A-Za-z0-9_])/, 'a logger or an output stream'],
  [/^[ \t]*(?:@[A-Za-z_]+[ \t]+)*import[ \t]+(?:os|OSLog)(?![A-Za-z0-9_.])/m, 'the system log imported'],
  [/(?<![A-Za-z0-9_])Tour\s*\.\s*note(?![A-Za-z0-9_])/, "the tour's log"],
];
/**
 * An import, with its attributes and its kind, and the module it names (rule net.import,
 * NET_IMPORTS): at the start of a line, or after a semicolon on a line it shares.
 */
const NET_IMPORT = /(?:^|;)[ \t]*(?:@[A-Za-z_]+[ \t]+)*import[ \t]+(?:(?:typealias|struct|class|enum|protocol|let|var|func)[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)/m;
/** The site's files that say where the site reads the live files (rule net.site), read beside the tree. */
const SITE_LIVE = {
  preview: '.github/workflows/preview.yml',
  files: 'web/src/data/files.ts',
  config: 'web/src/pwa/config.ts',
  generated: 'web/src/types/generated/index.ts',
  proxy: 'status/shared/live-proxy.ts',
  parts: 'web/src/data/open-address.ts',
};

/**
 * (c) The one file of SnowlightCore that makes an address (route step 7, R36), and how (rule
 * core.address): the site's data folder, written once, and a URL made in one form below it,
 * from a path that file has checked. It reads nothing from it; the kit's Net/ does.
 */
const SITE_FILES = 'ios/SnowlightCore/Sources/SnowlightCore/Files/SiteFiles.swift';
const SITE_DATA = 'https://snowlightmap.com/data/';
const FORM_SITE_FOLDER = /private\s+let\s+siteDataFolder\s*=\s*"https:\/\/snowlightmap\.com\/data\/"/;
const FORM_SITE_URL = /URL\s*\(\s*string\s*:\s*siteDataFolder\s*\+\s*path\s*\)/;

/**
 * (c) The other file of SnowlightCore that makes an address (R36d), and how (rule core.address):
 * the two live roots, written once each and read only where their two values are made; one URL,
 * made of a root (a `LiveRoot`'s text, which only this file can make) and one of the four paths,
 * the fourth with a real calendar day in it (a `LiveDay`'s text, checked where it is made);
 * and no other address but the scheme a root of the site's list must begin with.
 */
const LIVE_ADDRESS = 'ios/SnowlightCore/Sources/SnowlightCore/Files/LiveAddress.swift';
const LIVE_ADDRESS_LITERALS = new Set([LIVE_ROOT, LIVE_SECOND_ROOT, 'https://']);
const exactly = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const FORM_FIRST_ROOT = new RegExp(`private\\s+let\\s+firstLiveRoot\\s*=\\s*"${exactly(LIVE_ROOT)}"`);
const FORM_SECOND_ROOT = new RegExp(`private\\s+let\\s+secondLiveRoot\\s*=\\s*"${exactly(LIVE_SECOND_ROOT)}"`);
const FORM_FIRST_MADE = /static\s+let\s+first\s*=\s*LiveRoot\s*\(\s*written\s*:\s*firstLiveRoot\s*\)/;
const FORM_SECOND_MADE = /static\s+let\s+second\s*=\s*LiveRoot\s*\(\s*written\s*:\s*secondLiveRoot\s*\)/;
const FORM_LIVE_URL = /let\s+path\s*=\s*livePath\s*\(\s*file\s*\)\s*guard\s+let\s+address\s*=\s*URL\s*\(\s*string\s*:\s*root\s*\.\s*text\s*\+\s*path\s*\)/;
/** A root the site's list names is one only through the check, whole. */
const FORM_SERVED = /init\s*\?\s*\(\s*served\s+text\s*:\s*String\s*\?\s*\)\s*\{\s*guard\s+let\s+root\s*=\s*text\s*,\s*isLiveRoot\s*\(\s*Array\s*\(\s*root\s*\.\s*utf8\s*\)\s*\)\s*else\s*\{\s*return\s+nil\s*\}\s*self\s*\.\s*text\s*=\s*root\s*\}/;
const FORM_WRITTEN = /private\s+init\s*\(\s*written\s+text\s*:\s*String\s*\)\s*\{\s*self\s*\.\s*text\s*=\s*text\s*\}/;
/** A day is one only through the check, whole, and its path is made in one form. */
const FORM_LIVE_DAY = /struct\s+LiveDay\s*:\s*Equatable\s*,\s*Hashable\s*,\s*Sendable\s*\{\s*let\s+text\s*:\s*String\s*init\s*\?\s*\(\s*_\s+day\s*:\s*String\s*\)\s*\{\s*guard\s+let\s+start\s*=\s*siteDayStart\s*\(\s*day\s*\)\s*,\s*isoDay\s*\(\s*start\s*\)\s*==\s*day\s*else\s*\{\s*return\s+nil\s*\}\s*text\s*=\s*day\s*\}\s*\}/;
const FORM_DAY_PATH = /case\s*\.\s*day\s*\(\s*let\s+day\s*\)\s*:\s*return\s+"live\/days\/"\s*\+\s*day\s*\.\s*text\s*\+\s*"\.json"\s*case/;
/** A part is one only through the check, whole, and its path is made in one form, with a number and nothing else in it. */
const FORM_LIVE_PART = new RegExp(String.raw`struct\s+LivePart\s*:\s*Equatable\s*,\s*Hashable\s*,\s*Sendable\s*\{\s*let\s+number\s*:\s*Int\s*static\s+let\s+count\s*=\s*${LIVE_PARTS}\s*init\s*\?\s*\(\s*number\s*:\s*Int\s*\)\s*\{\s*guard\s+number\s*>=\s*0\s*,\s*number\s*<\s*LivePart\s*\.\s*count\s*else\s*\{\s*return\s+nil\s*\}\s*self\s*\.\s*number\s*=\s*number\s*\}`);
const FORM_LIVE_PART_OF = /self\s*\.\s*init\s*\(\s*number\s*:\s*whole\s*%\s*LivePart\s*\.\s*count\s*\)/;
const FORM_LIVE_PART_HELD = /return\s+fields\?\["part"\]\s*==\s*JSONValue\s*\.\s*number\s*\(\s*Double\s*\(\s*number\s*\)\s*\)\s*&&\s*fields\?\["parts"\]\s*==\s*JSONValue\s*\.\s*number\s*\(\s*Double\s*\(\s*LivePart\s*\.\s*count\s*\)\s*\)/;
const FORM_PART_PATH = /case\s*\.\s*part\s*\(\s*let\s+part\s*\)\s*:\s*return\s+"predictions\/parts\/"\s*\+\s*String\s*\(\s*part\s*\.\s*number\s*\)\s*\+\s*"\.json"\s*\}/;
const FORM_HABITS_PATH = /case\s*\.\s*habits\s*\(\s*let\s+part\s*\)\s*:\s*return\s+"predictions\/habits\/"\s*\+\s*String\s*\(\s*part\s*\.\s*number\s*\)\s*\+\s*"\.json"\s*case/;
const FORM_STANDING_PATH = /case\s*\.\s*standing\s*\(\s*let\s+stamp\s*\)\s*:\s*return\s+"predictions\/standing\/"\s*\+\s*stamp\s*\.\s*text\s*\+\s*"\.json"\s*case/;
/** Its names, each in its forms and as often as it may be, and a change to the clean sample that breaks it. */
const LIVE_ADDRESS_FORMS = [
  {
    name: /(?<![A-Za-z0-9_])\.\s*habits(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_HABITS_PATH], count: [1, 1],
    what: "a habit file's path in one form (case .habits(let part): return \"predictions/habits/\" + String(part.number) + \".json\")",
    breaks: [
      ['"predictions/habits/" + String(part.number) + ".json"', '"predictions/habits/" + String(part.number) + school + ".json"', 'more than the number in its path'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])\.\s*standing(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_STANDING_PATH], count: [1, 1],
    what: "the standing file's path in one form (case .standing(let stamp): return \"predictions/standing/\" + stamp.text + \".json\")",
    breaks: [
      ['stamp.text + ".json"', 'stamp.text + school + ".json"', 'more than the stamp in its path'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])LiveDay(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_LIVE_DAY], count: [1, 1],
    what: 'a day made only of a real calendar day (init?(_ day: String) { guard let start = siteDayStart(day), isoDay(start) == day else { return nil } text = day })',
    breaks: [
      ['isoDay(start) == day', 'start >= 0', 'a day not checked whole'],
      ['        text = day\n', '        text = day + "/../covered"\n', 'a day with more after it'],
      ['    let text: String\n    init?(_ day', '    var text: String\n    init?(_ day', 'a day that can be changed'],
      ['struct LiveDay: Equatable, Hashable, Sendable {', 'extension LiveDay {\n    init(any text: String) {\n        self.text = text\n    }\n}\npublic struct LiveDay: Equatable, Hashable, Sendable {', 'a day made of any text'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])\.\s*day(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_DAY_PATH], count: [1, 1],
    what: "a day's path in one form (case .day(let day): return \"live/days/\" + day.text + \".json\")",
    breaks: [
      ['"live/days/" + day.text + ".json"', '"live/days/" + day.text + name + ".json"', 'more than the day in its path'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])LivePart(?![A-Za-z0-9_])/, read: 'uncommented', forms: [FORM_LIVE_PART, FORM_LIVE_PART_OF, FORM_LIVE_PART_HELD], count: [4, 4],
    what: `a part made only of a number below ${LIVE_PARTS}, the site's own count of them, and a file taken for it only where it says so itself`,
    breaks: [
      ['number >= 0, number < LivePart.count', 'number >= 0, LivePart.count > 0', 'a part with no end to its number'],
      [`static let count = ${LIVE_PARTS}`, 'static let count = 128', 'another count of parts than the site has'],
      ['fields?["part"] == JSONValue.number(Double(number)) && ', '', 'a file taken for a part that does not say which it is'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])\.\s*part(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_PART_PATH], count: [1, 1],
    what: "a part's path in one form (case .part(let part): return \"predictions/parts/\" + String(part.number) + \".json\")",
    breaks: [
      ['"predictions/parts/" + String(part.number)', '"predictions/parts/" + String(part.number) + school', 'more than the number in its path'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])(?:NS)?URL\s*(?:\.\s*init\s*)?\(/, read: 'code', forms: [FORM_LIVE_URL], count: [1, 1],
    what: 'one URL, a root and one of the four paths (let path = livePath(file), then guard let address = URL(string: root.text + path))',
    breaks: [
      ['URL(string: root.text + path)', 'URL(string: path)'],
      ['URL(string: root.text + path)', 'URL(string: root.text + path + "?school=1")'],
      ['        self.address = address\n', '        self.address = URL(string: root.text) ?? address\n'],
      ['        let path = livePath(file)\n', '        let path = "live/covered.json"\n'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])firstLiveRoot(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_FIRST_ROOT, FORM_FIRST_MADE], count: [2, 2],
    what: `the first live root, written once (private let firstLiveRoot = "${LIVE_ROOT}") and named only where its value is made`,
    breaks: [
      [`"${LIVE_ROOT}"`, '"https://example.github.io/live/v1/"'],
      ['LiveRoot(written: firstLiveRoot)', 'LiveRoot(written: firstLiveRoot + "beta/")'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])secondLiveRoot(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_SECOND_ROOT, FORM_SECOND_MADE], count: [2, 2],
    what: `the second live root, written once (private let secondLiveRoot = "${LIVE_SECOND_ROOT}") and named only where its value is made`,
    breaks: [
      [`"${LIVE_SECOND_ROOT}"`, '"https://status.example.com/api/live/v1/"'],
      [`"${LIVE_SECOND_ROOT}"`, '"http://status.snowlightmap.com/api/live/v1/"'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])written(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_WRITTEN, FORM_FIRST_MADE, FORM_SECOND_MADE], count: [3, 3],
    what: 'a root made of text unchecked only from the two written here (private init(written text: String))',
    breaks: [
      ['    private init(written', '    init(written'],
      ['    static let second = LiveRoot(written: secondLiveRoot)\n', '    static let second = LiveRoot(written: secondLiveRoot)\n    static func other(_ text: String) -> LiveRoot {\n        LiveRoot(written: text)\n    }\n', 'a root made of any text'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])served(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_SERVED, /LiveRoot\s*\(\s*served\s*:\s*(?:root|fallback)\s*\)/], count: [3, 3],
    what: "a root the site's list names taken only through the check, whole (init?(served text: String?) { guard let root = text, isLiveRoot(Array(root.utf8)) else { return nil } self.text = root })",
    breaks: [
      ['isLiveRoot(Array(root.utf8))', '!root.isEmpty'],
      ['        self.text = root\n', '        self.text = root + "v2/"\n'],
    ],
  },
];

/**
 * (c) The two addresses a person may take out of a school's page (lead R39), and how (rule core.link):
 * the site's link to the school, text alone, made of an id the site's check takes, and the call to its
 * phone, one URL made of ten digits. No other text of the app may start a call, a message or a mail.
 */
const SCHOOL_LINK = 'ios/SnowlightCore/Sources/SnowlightCore/Files/SchoolLink.swift';
const SCHOOL_PAGE = 'https://snowlightmap.com/?school=';
const SCHOOL_CALL = 'tel:+1';
const FORM_SCHOOL_PAGE = new RegExp(`private\\s+let\\s+schoolPage\\s*=\\s*"${exactly(SCHOOL_PAGE)}"`);
const FORM_SCHOOL_CALL = new RegExp(`private\\s+let\\s+schoolCall\\s*=\\s*"${exactly(SCHOOL_CALL)}"`);
const FORM_LINK_MADE = /init\s*\?\s*\(\s*school\s+id\s*:\s*String\s*\)\s*\{\s*guard\s+isSchoolId\s*\(\s*id\s*\)\s*else\s*\{\s*return\s+nil\s*\}\s*text\s*=\s*schoolPage\s*\+\s*id\s*\}/;
const FORM_CALL_MADE = /init\s*\?\s*\(\s*phone\s+digits\s*:\s*String\s*\)\s*\{\s*guard\s+isTenDigits\s*\(\s*digits\s*\)\s*,\s*let\s+address\s*=\s*URL\s*\(\s*string\s*:\s*schoolCall\s*\+\s*digits\s*\)\s*else\s*\{\s*return\s+nil\s*\}\s*self\s*\.\s*address\s*=\s*address\s*\}/;
const FORM_TEN_DIGITS = /func\s+isTenDigits\s*\(\s*_\s+text\s*:\s*String\s*\)\s*->\s*Bool\s*\{\s*let\s+units\s*=\s*Array\s*\(\s*text\s*\.\s*utf16\s*\)\s*return\s+units\s*\.\s*count\s*==\s*10\s*&&\s*units\s*\.\s*allSatisfy\s*\{\s*\$0\s*>=\s*0x30\s*&&\s*\$0\s*<=\s*0x39\s*\}\s*\}/;
/** Its names, each in its forms and as often as it may be, and a change to the clean sample that breaks it. */
const SCHOOL_LINK_FORMS = [
  {
    name: /(?<![A-Za-z0-9_])(?:NS)?URL\s*(?:\.\s*init\s*)?\(/, read: 'code', forms: [FORM_CALL_MADE], count: [1, 1],
    what: 'one URL, the call to ten digits (guard isTenDigits(digits), let address = URL(string: schoolCall + digits) else { return nil })',
    breaks: [
      ['guard isTenDigits(digits), let address', 'guard let address'],
      ['URL(string: schoolCall + digits)', 'URL(string: digits)'],
      ['        text = schoolPage + id\n', '        text = schoolPage + id\n        let page = URL(string: text)\n', "a URL made of the site's link, which something could read"],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])schoolPage(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_SCHOOL_PAGE, FORM_LINK_MADE], count: [2, 2],
    what: `the site's page, written once (private let schoolPage = "${SCHOOL_PAGE}") and followed only by an id the site's check takes`,
    breaks: [
      [`"${SCHOOL_PAGE}"`, '"https://example.com/?school="'],
      [`"${SCHOOL_PAGE}"`, '"http://snowlightmap.com/?school="'],
      ['guard isSchoolId(id) else', 'guard !id.isEmpty else'],
      ['text = schoolPage + id', 'text = schoolPage + id + "&from=app"'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])schoolCall(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_SCHOOL_CALL, FORM_CALL_MADE], count: [2, 2],
    what: `the call, written once (private let schoolCall = "${SCHOOL_CALL}") and followed only by ten digits`,
    breaks: [[`"${SCHOOL_CALL}"`, '"telprompt:+1"'], [`"${SCHOOL_CALL}"`, '"sms:+1"']],
  },
  {
    name: /(?<![A-Za-z0-9_])isTenDigits(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_TEN_DIGITS, FORM_CALL_MADE], count: [2, 2],
    what: 'ten digits and nothing else (units.count == 10 && units.allSatisfy { $0 >= 0x30 && $0 <= 0x39 })',
    breaks: [['units.count == 10 && ', ''], ['$0 <= 0x39', '$0 <= 0x7A']],
  },
];
/** Text that starts a call, a message or a mail when it is opened. */
const CONTACT_LITERAL = /^(?:tel|telprompt|sms|mailto|facetime|facetime-audio):/i;

/**
 * (c) The share sheet (rule view.share): the kit's one file that reads a ShownText's characters opens it,
 * once, over the text SnowlightCore made for it. No view may hand it anything else, nor open the older one.
 */
const FORM_SHARE = /ShareLink\s*\(\s*item\s*:\s*share\s*\.\s*text\s*\.\s*drawnString\s*,\s*subject\s*:\s*share\s*\.\s*title\s*\?\s*\.\s*text\s*\)/;
/**
 * The one other way (rule view.share), for the school's page alone: the sheet that hands over the card's picture and the same
 * text, made once; the class iOS asks for the picture, whose answers are the kit's own; and, in Shell/Names.swift, the two
 * apps that are given the story's shape, asked by name and in no other way.
 */
const FORMS_SHARE_CARD = [
  [/UIActivityViewController\s*\(\s*activityItems\s*:\s*\[\s*SharedCard\s*\(\s*share\s*:\s*share\s*,\s*post\s*:\s*post\s*,\s*story\s*:\s*story\s*\)\s*,\s*share\s*\.\s*text\s*\.\s*drawnString\s*\]\s*,\s*applicationActivities\s*:\s*nil\s*\)/, 1],
  [/private\s+final\s+class\s+SharedCard\s*:\s*NSObject\s*,\s*UIActivityItemSource\s*\{/, 1],
  [/func\s+activityViewController(?:PlaceholderItem|LinkMetadata)?\s*\(\s*_\s+sheet\s*:\s*UIActivityViewController\s*(?:,\s*(?:itemForActivityType|subjectForActivityType)\s+activity\s*:\s*UIActivity\s*\.\s*ActivityType\s*\?\s*)?\)/, 4],
];
const FORM_STORY_APPS = /static\s+func\s+has\s*\(\s*_\s+activity\s*:\s*UIActivity\s*\.\s*ActivityType\s*\?\s*\)\s*->\s*Bool\s*\{\s*names\s*\.\s*contains\s*\{\s*name\s+in\s+activity\s*==\s*UIActivity\s*\.\s*ActivityType\s*\(\s*name\s*\)\s*\}\s*\}/;
const SHARE_NAMES = /(?<![A-Za-z0-9_])(?:ShareLink|SharePreview|UIActivityViewController|UIActivityItemSource|UIActivity|Transferable|shareLink)(?![A-Za-z0-9_])/;

/**
 * (c) The last file of SnowlightCore that makes an address (lead R39), and how (rule core.address):
 * the site's own with the mark that asks for a page, written once, and one URL, of it and a page's
 * name, each a name the site's own list of pages has (web/src/app/legal.ts).
 */
const SITE_PAGES = 'ios/SnowlightCore/Sources/SnowlightCore/Files/SitePages.swift';
const SITE_PAGES_LITERALS = ['https://snowlightmap.com/?', 'how', 'app-privacy', 'support'];
const SITE_PAGES_FORMS = [
  [/(?<![A-Za-z0-9_])(?:NS)?URL\s*(?:\.\s*init\s*)?\(/, 1, 'one URL (URL(string: sitePageAsked + name))'],
  [/(?<![A-Za-z0-9_])sitePageAsked(?![A-Za-z0-9_])/, 2, "the site's address, written once (private let sitePageAsked = \"https://snowlightmap.com/?\") and named only where the one URL is made"],
];
const FORM_PAGE_ASKED = /private let sitePageAsked = "https:\/\/snowlightmap\.com\/\?"/;
const FORM_PAGE_URL = /return URL\(string: sitePageAsked \+ name\)/;
/** The site's own list of the pages its address may ask for. */
const SITE_PAGES_SITE = 'web/src/app/legal.ts';
const SITE_PAGES_LIST = /^const PAGES: readonly LegalPageName\[\] = \[([^\]\n]*)\];$/m;

/**
 * (j) The address of a live update (Files/CardLink.swift) and how it is made and read (rule core.card): the site's
 * link to the school, one mark and one day, one URL made of them; and one read out of a message is a card's only
 * where the address made again from what was read is that very text.
 */
const CARD_LINK = 'ios/SnowlightCore/Sources/SnowlightCore/Files/CardLink.swift';
const CARD_MARK = '&card=1&day=';
const CARD_IN_APP = 'snowlight://school/';
const CARD_LINK_LITERALS = [CARD_MARK, '=', CARD_IN_APP];
const FORM_CARD_IN_APP = new RegExp(`private\\s+let\\s+appPage\\s*=\\s*"${exactly(CARD_IN_APP)}"`);
const FORM_CARD_TAP = /public var inApp: URL\? \{\s*return CardLink\.page\(of: school\)\s*\}(?:\s*\/\/\/[^\n]*)*\s*public static func page\(of school: HomeSchool\) -> URL\? \{\s*return URL\(string: appPage \+ school\.id\)\s*\}/;
const FORM_CARD_OPENED = /guard text\.hasPrefix\(appPage\), let id = parseSchoolId\(String\(text\.dropFirst\(appPage\.count\)\)\), appPage \+ id == text else \{\s*return nil\s*\}\s*return HomeSchool\(id: id\)/;
const FORM_CARD_MARK = new RegExp(`private\\s+let\\s+cardMark\\s*=\\s*"${exactly(CARD_MARK)}"`);
const FORM_CARD_MADE = /init\?\(school: HomeSchool, day: String\) \{\s*guard let link = SchoolLink\(school: school\.id\), \(try\? parseLocalDate\(day\)\) != nil, let address = URL\(string: link\.text \+ cardMark \+ day\) else \{\s*return nil\s*\}/;
const FORM_CARD_READ = /init\?\(sent text: String\) \{\s*guard let mark = text\.range\(of: cardMark\)/;
const FORM_CARD_SAME = /guard let link = CardLink\(school: HomeSchool\(id: id\), day: String\(text\[mark\.upperBound\.\.\.\]\)\), link\.address\.absoluteString == text else \{\s*return nil\s*\}\s*self = link\s*\}/;
/** Its names, each in its forms and as often as it may be, and a change to the clean sample that breaks it. */
const CARD_LINK_FORMS = [
  {
    name: /(?<![A-Za-z0-9_])(?:NS)?URL\s*(?:\.\s*init\s*)?\(/, read: 'code', forms: [FORM_CARD_MADE, FORM_CARD_TAP], count: [2, 2],
    what: "two URLs: the site's link to a school with the mark and a real day after it (URL(string: link.text + cardMark + day)), and the school in the app (URL(string: appPage + school.id))",
    breaks: [
      ['link.text + cardMark + day)', 'cardMark + day)'],
      ['(try? parseLocalDate(day)) != nil, ', ''],
      ['link.text + cardMark + day)', 'link.text + cardMark + day + "&from=app")'],
      ['appPage + school.id)', 'appPage + school.id + day)'],
    ],
  },
  {
    name: /(?<![A-Za-z0-9_])appPage(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_CARD_IN_APP, FORM_CARD_TAP, FORM_CARD_OPENED], count: [5, 5],
    what: `the app's own address, written once (private let appPage = "${CARD_IN_APP}"), and taken only where it is that very text before a school's id`,
    breaks: [[', appPage + id == text', ''], [`"${CARD_IN_APP}"`, '"https://school/"']],
  },
  {
    name: /(?<![A-Za-z0-9_])cardMark(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_CARD_MARK, FORM_CARD_MADE, FORM_CARD_READ], count: [3, 3],
    what: `the mark, written once (private let cardMark = "${CARD_MARK}"), put after the link once and looked for once`,
    breaks: [[`"${CARD_MARK}"`, '"&card=1&who=me&day="']],
  },
  {
    name: /self = link/, read: 'code', forms: [FORM_CARD_SAME], count: [1, 1],
    what: "a message's address taken only where the card's own, made again, is that very text (link.address.absoluteString == text)",
    breaks: [[', link.address.absoluteString == text', ''], ['link.address.absoluteString == text', '!text.isEmpty']],
  },
];

/**
 * (j) The app's part in Messages (rule card.extension): its files, the names a view may not use with the one form each
 * file may use them in, and what no file of it, nor the two of the kit that start a live update, may do.
 */
const CARD_READS = `${CARD}CardReads.swift`;
const CARD_STORE = `${CARD}CardStore.swift`;
const CARD_CONTROLLER = `${CARD}CardViewController.swift`;
const CARD_PICTURES = `${CARD}Pictures.swift`;
const CARD_PLIST = `${CARD}Info.plist`;
/** What iOS brings to the app: its own address, by which a tap on a card opens a school. */
const CARD_OPENS = `${CARD}Opens.plist`;
const CARD_FILES = new Set([CARD_READS, CARD_STORE, CARD_CONTROLLER, CARD_PICTURES, CARD_PLIST, CARD_OPENS, `${CARD}PrivacyInfo.xcprivacy`]);
const CARD_ICONS = `${CARD}Icons.xcassets/`;
const TEXT_DIR = 'ios/SnowlightKit/Sources/SnowlightKit/Text/';
const THIS_APP = 'ios/SnowlightKit/Sources/SnowlightKit/Text/ThisApp.swift';
const CARD_BUNDLE = 'SnowlightCard.appex';
const LIVE_CARD_VIEW = `${TEXT_DIR}LiveCardView.swift`;
const FORM_HAS_CARD = new RegExp(`static let hasCard: Bool = \\{\\s*guard let parts = Bundle\\.main\\.builtInPlugInsURL else \\{\\s*return false\\s*\\}\\s*return \\(try\\? parts\\.appending\\(component: "${exactly(CARD_BUNDLE)}"\\)\\.checkResourceIsReachable\\(\\)\\) == true\\s*\\}\\(\\)`);
/** The forms of each file, each there exactly once: [the file, the form, what it is, a change to the clean sample that breaks it]. */
const CARD_FORMS = [
  [CARD_READS, /let site: SiteFetcher = CardReads\.site \?\? SiteFetcher\(\)\s*CardReads\.site = site\s*live = LiveSchool\(site: site, for: LiveReader\.card\)/, "a school's one reader, in the small form (LiveSchool(site: site, for: LiveReader.card)), over the one fetcher of the site's files", ['LiveReader.card', 'LiveReader.app']],
  [CARD_READS, /if held == nil \{\s*reads\.live\.saved\(Array\(shared\.keys\)\)\s*reads\.live\.show\(school\)\s*reads\.live\.front\(true\)\s*\}/, 'its start, with the first card of the school, the copies of schools with no card deleted (saved(Array(shared.keys)), show(school), front(true))', ['live.show(school)', 'live.show(home)']],
  [CARD_READS, /let held: CardReads\? = shared\[school\]\s*let reads: CardReads = held \?\? CardReads\(school\)\s*shared\[school\] = reads/, 'the one there is, for every card of the school (shared[school] ?? CardReads(school))', ['held ?? CardReads(school)', 'CardReads(school)']],
  [CARD_READS, /if reads\.cards\.isEmpty \{\s*shared\[reads\.school\] = nil\s*reads\.end\(\)/, "let go once the school's last card has left the screen (if reads.cards.isEmpty { shared[reads.school] = nil, reads.end() })", ['shared[reads.school] = nil\n', '']],
  [CARD_READS, /private func end\(\) \{\s*live\.stepped = nil\s*live\.front\(false\)\s*live\.show\(nil\)\s*\}/, 'and its end (front(false), show(nil))', ['live.front(false)\n', '']],
  [CARD_STORE, /init\(address: URL\?\) \{\s*link = address\.flatMap \{ CardLink\(message: \$0\) \}/, "the message's address read by CardLink alone", ['CardLink(message: $0)', 'CardLink(any: $0)']],
  [CARD_STORE, /memory = CardMemory\.kept\(of: link, in: UserDefaults\.standard\)/, 'what the card last said, read', ['CardMemory.kept(of: link, in: UserDefaults.standard)', 'Other.kept(UserDefaults.standard)']],
  [CARD_STORE, /said\.keep\(of: link, in: UserDefaults\.standard\)/, 'and kept', ['said.keep(of: link, in: UserDefaults.standard)', 'UserDefaults.standard.set(link)']],
  [CARD_CONTROLLER, /private var address: URL\?/, 'the address drawn', ['private var address: URL?', 'private var other: URL?']],
  [CARD_CONTROLLER, /let message: URL\? = conversation\.selectedMessage\?\.url/, "the message's address", ['conversation.selectedMessage?.url', 'other']],
  [CARD_CONTROLLER, /guard let address, let page = CardLink\(message: address\)\?\.inApp else \{\s*return\s*\}\s*extensionContext\?\.open\(page\)/, "a tap opens the card's own school in the app and nothing else (CardLink(message: address)?.inApp)", ['open(page)', 'open(address)']],
  [CARD_CONTROLLER, /private func sayFirst\(\) \{\s*loadViewIfNeeded\(\)\s*let isBubble: Bool = presentationStyle == \.transcript\s*guard !hasDrawn, isBubble != isOfBubble else \{\s*return\s*\}\s*isOfBubble = isBubble\s*guard isBubble else \{\s*show\(UIHostingController\(rootView: HowToText\(\)\)\)\s*return\s*\}\s*show\(UIHostingController\(rootView: CardInBubble\(card: LiveCard\.untold\)/, 'a bubble says to tap it as soon as it is there, with no wait, and the list of apps where a card is sent from (sayFirst)', ['show(UIHostingController(rootView: CardInBubble', 'later(UIHostingController(rootView: CardInBubble']],
  // iOS does not say which of its calls comes first, so each says the first words.
  [CARD_CONTROLLER, /super\.viewDidLoad\(\)(?:(?!\bfunc\b)[\s\S])*?\bsayFirst\(\)\s*\}/, 'the first words with the view itself (viewDidLoad)', ['        setUp()\n        sayFirst()\n', '        setUp()\n']],
  [CARD_CONTROLLER, /super\.viewWillLayoutSubviews\(\)\s*sayFirst\(\)\s*\}/, 'and before anything is laid out (viewWillLayoutSubviews)', ['super.viewWillLayoutSubviews()\n        sayFirst()\n', 'super.viewWillLayoutSubviews()\n']],
  // The bubble asked to say which message it is forgets that it was, so a card opened much later never draws in it.
  [CARD_CONTROLLER, /CardViewController\.asking = nil\s*if let asked = CardViewController\.asked, Duration\.milliseconds\(DeviceClock\.forward\(\) - asked\) < CardViewController\.answers \{\s*bubble\.draw\(conversation\)\s*\}/, 'the bubble that asked which message it is, answered only soon after (Duration.milliseconds(DeviceClock.forward() - asked) < answers)', ['Duration.milliseconds(DeviceClock.forward() - asked) < CardViewController.answers', 'asked != nil']],
  // A card put away half way to a closing begins anew when it comes back: a whole snowflake with no word is no face of it.
  [LIVE_CARD_VIEW, /\.onAppear \{\s*if drawn == nil \{\s*drawn = first\s*\}\s*\}\s*\.onDisappear \{\s*moving\?\.cancel\(\)\s*moving = nil\s*drawn = nil\s*\}/, 'the card that leaves the screen forgets how far it was drawn (.onDisappear { moving?.cancel(), moving = nil, drawn = nil })', ['drawn = nil\n', '']],
  [CARD_PICTURES, /extension Bundle \{\s*static var module: Bundle \{\s*Bundle\.main\s*\}\s*\}/, "the drawings of this part's own bundle", ['Bundle.main', 'Bundle(for: Other.self)']],
];
const CARD_NEVER = [
  [/\.\s*(?:insert|send|sendText|sendAttachment|insertText|insertAttachment)\s*\(/, 'a message put in the field or sent: iOS\'s own sheet does that, by the person\'s hand', 'conversation.send(message)'],
  [/(?<![A-Za-z0-9_])(?:localParticipantIdentifier|remoteParticipantIdentifiers|senderParticipantIdentifier)(?![A-Za-z0-9_])/, 'who is in the chat', 'let who = conversation.remoteParticipantIdentifiers'],
  [/(?<![A-Za-z0-9_])(?:recipients|didStartSending|didReceive|didCancelSending)(?![A-Za-z0-9_])/, 'who a message goes to, or that one was sent', 'sheet.recipients = names'],
];
/** Every key and value of the file that gives the app its address, and of the card's own Info.plist, in order. */
const CARD_OPENS_HOLDS = 'CFBundleURLTypes CFBundleTypeRole Viewer CFBundleURLName school CFBundleURLSchemes snowlight SnowlightGroup group.$(SNOWLIGHT_APP_ID) CADisableMinimumFrameDurationOnPhone';
const CARD_PLIST_HOLDS = 'NSExtension NSExtensionPointIdentifier com.apple.message-payload-provider NSExtensionPrincipalClass CardViewController';

/**
 * (i) The widgets of the Lock Screen and the Home Screen (rule widget.lock). Their folder holds the files named here and no other, and its code is
 * held to every rule of a view: no words of its own, no clock, no store, no request. It reads through the kit's own
 * Net/ in one form, once for both sizes, and in the small form that never asks for a file of the whole country. The app
 * leaves three things for them in the folder of the one app group: the home school's id and the list of those saved
 * (Net/SharedPlace.swift), and the night map's pictures, which it alone draws (Net/NightFiles.swift, Map/NightPictures.swift); and one
 * file of the kit has them drawn anew (Shell/LockWidgets.swift). project-widget.yml is project.yml whole, with this
 * extension, and the live card's (j) by one line that can be taken out; to the app's own target it adds
 * WIDGET_APP_LINES and nothing else. project.yml names none of it.
 */
const WIDGET_DIR = 'ios/Widget/';
const WIDGET_LOCK = `${WIDGET_DIR}LockWidget.swift`;
const WIDGET_VIEWS = `${WIDGET_DIR}LockViews.swift`;
const WIDGET_READS = `${WIDGET_DIR}WidgetReads.swift`;
const WIDGET_GROUP = `${WIDGET_DIR}AppGroup.entitlements`;
const WIDGET_PLIST = `${WIDGET_DIR}Info.plist`;
const WIDGET_PRIVACY = `${WIDGET_DIR}PrivacyInfo.xcprivacy`;
const WIDGET_HOME = `${WIDGET_DIR}HomeWidget.swift`;
const WIDGET_NIGHT = `${WIDGET_DIR}HomeViews.swift`;
/** Its other two looks, and the ways to pick one of the three. */
const WIDGET_LOOKS = `${WIDGET_DIR}HomeLooks.swift`;
const WIDGET_HILL = `${WIDGET_DIR}HillViews.swift`;
const WIDGET_BEAMS = `${WIDGET_DIR}BeamViews.swift`;
/** The gallery's made-up maps of the two looks that have one, a picture a size for each kind of screen. */
const WIDGET_PICTURES = ['night', 'beams'].flatMap((look) => ['small', 'medium', 'large'].map((size) => `${look}.${size}`))
  .flatMap((name) => ['Contents.json', `${name}@2x.png`, `${name}@3x.png`].map((one) => `${WIDGET_DIR}Night.xcassets/${name}.imageset/${one}`));
const WIDGET_FILES = new Set([`${WIDGET_DIR}StormCard.swift`, WIDGET_LOCK, WIDGET_VIEWS, WIDGET_HOME, WIDGET_NIGHT, WIDGET_LOOKS, WIDGET_HILL, WIDGET_BEAMS, WIDGET_READS, WIDGET_GROUP, WIDGET_PLIST, WIDGET_PRIVACY, `${WIDGET_DIR}Night.xcassets/Contents.json`, ...WIDGET_PICTURES]);
const WIDGET_PROJECT = 'ios/project-widget.yml';
const CARD_PROJECT = 'ios/project-card.yml';
const SHARED_PLACE = `${NET_DIR}SharedPlace.swift`;
const PICTURE_DIR = 'ios/SnowlightKit/Sources/SnowlightKit/Picture/';
/** The pictures as the pages draw them, which alone asks whether this build has the shared folder. */
const SCHOOL_PICTURES = `${PICTURE_DIR}SchoolPictures.swift`;
const FORM_CAN_KEEP = /^SharedPlace\.folder\(\) != nil(?![^\n])/;
const LOCK_WIDGETS = 'ios/SnowlightKit/Sources/SnowlightKit/Shell/LockWidgets.swift';
const NIGHT_FILES = `${NET_DIR}NightFiles.swift`;
const NIGHT_PICTURES = 'ios/SnowlightKit/Sources/SnowlightKit/Map/NightPictures.swift';
const WIDGET_KIND = 'snowlight.lock';
/**
 * The Home Screen's own name in iOS, and what its editor asks for: iOS reads that word from the source as the app is
 * built, so it cannot come from SnowlightCore. It has to be a word of the app's list all the same.
 */
const WIDGET_HOME_KIND = 'snowlight.home';
const WIDGET_HOME_WORD = 'School';
/** The same of its looks: their names in iOS, and the words of the editor's second line, each beside the one of AppWords it has to be. */
const WIDGET_LOOK_KINDS = ['snowlight.hill', 'snowlight.beams'];
const WIDGET_LOOK_WORDS = new Map([['homeLook', 'Look'], ['nightMap', 'Night map'], ['snowHill', 'Snow hill'], ['lightBeams', 'Light beams']]);
/** A form as it is written, whatever the spaces. */
const asWritten = (text) => new RegExp(text.trim().split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'));
const WIDGET_GROUP_KEY = 'SnowlightGroup';
const WIDGET_GROUP_NAME = 'group.$(SNOWLIGHT_APP_ID)';
/** The forms of each file, each there exactly once: [the file, the form, what it is, a change to the clean sample that breaks it]. */
const WIDGET_FORMS = [
  [WIDGET_LOCK, /\.supportedFamilies\(\[\.accessoryCircular, \.accessoryRectangular\]\)/, "the Lock Screen's two sizes and no other (.supportedFamilies([.accessoryCircular, .accessoryRectangular])): the Home Screen's are HomeWidget.swift's", ['.accessoryRectangular]', '.accessoryRectangular, .systemSmall]']],
  [WIDGET_LOCK, /\.configurationDisplayName\(Glance\.name\.text\)\s*\.description\(Glance\.about\.text\)/, "the widgets' name and what they show, SnowlightCore's (.configurationDisplayName(Glance.name.text), .description(Glance.about.text))", ['Glance.about.text', 'other']],
  [WIDGET_LOCK, /private func moment\(_ milliseconds: Int64\) -> Date \{\s*Date\(timeIntervalSince1970: Double\(milliseconds\) \* 0\.001\)\s*\}/, "a moment SnowlightCore names, as iOS wants it (Date(timeIntervalSince1970: Double(milliseconds) * 0.001))", ['Date(timeIntervalSince1970: Double(milliseconds) * 0.001)', 'Date()']],
  [WIDGET_LOCK, /completion\(Timeline\(entries: plan\.entries\.map \{ LockEntry\(\$0\) \}, policy: again\.map \{ TimelineReloadPolicy\.after\(\$0\) \} \?\? TimelineReloadPolicy\.never\)\)/, "every face SnowlightCore made, each with its moment, and its word of when to ask again (Timeline(entries: plan.entries.map { LockEntry($0) }, policy: ...))", ['plan.entries.map', 'plan.entries.prefix(1).map']],
  [WIDGET_VIEWS, /if let part = glance\.round\.ring \{\s*LockRing\(part: part\)\s*\}/, "the ring as SnowlightCore fills it (if let part = glance.round.ring { LockRing(part: part) })", ['LockRing(part: part)', 'LockRing(part: 1)']],
  [WIDGET_VIEWS, /\.accessibilityElement\(children: \.ignore\)\s*\.accessibilityLabel\(glance\.spoken\.text\)/, 'what VoiceOver says, whole (.accessibilityLabel(glance.spoken.text))', ['glance.spoken.text', 'glance.lines.first[0].text']],
  [WIDGET_VIEWS, /\.widgetURL\(glance\.page\)/, 'a tap opens its school in the app (.widgetURL(glance.page))', ['glance.page', 'other']],
  [WIDGET_READS, /private let live = LiveSchool\(site: SiteFetcher\(\), for: LiveReader\.widget\)/, "its one reader, in the small form (LiveSchool(site: SiteFetcher(), for: LiveReader.widget))", ['LiveReader.widget', 'LiveReader.app']],
  [WIDGET_READS, /if let kept = SharedPlace\.kept\(with: school\) \{\s*live\.saved\(kept\)\s*\}\s*live\.show\(school\)\s*live\.front\(true\)/, 'its start, for one school, with the copies of the saved ones and of those asked for kept (live.saved(kept), live.show(school), live.front(true))', ['live.saved(kept)\n', 'live.saved([school])\n']],
  [WIDGET_READS, /let ground: NightGround\? = NightFiles\.ground\(of: school\)\s*let read = Reading\(plan: live\.glances\(on: ground\), ground: ground\)\s*live\.front\(false\)\s*await live\.finished\(\)\s*return read/, 'its end, with what was read kept (live.front(false), await live.finished())', ['await live.finished()\n', '']],
  [SHARED_PLACE, new RegExp(String.raw`static func folder\(\) -> URL\? \{\s*guard let group = Bundle\.main\.object\(forInfoDictionaryKey: "${WIDGET_GROUP_KEY}"\) as\? String else \{\s*return nil\s*\}\s*return FileManager\.default\.containerURL\(forSecurityApplicationGroupIdentifier: group\)\s*\}`), "the app group's folder, by the name in the Info.plist", [`"${WIDGET_GROUP_KEY}"`, '"CFBundleIdentifier"']],
  [SHARED_PLACE, /let file: URL = SharedHome\.file\(in: folder\)\s*return SharedHome\(try\? Data\(contentsOf: file\), isThere: FileManager\.default\.fileExists\(atPath: file\.path\)\)/, 'the home school read, or that its file is there and does not read', ['isThere: FileManager.default.fileExists(atPath: file.path)', 'isThere: false']],
  [SHARED_PLACE, /let file: URL = SharedHome\.file\(in: folder\)\s*if let school = home \{\s*try\? SharedHome\.bytes\(of: school\)\.write\(to: file, options: \.atomic\)\s*\} else \{\s*try\? FileManager\.default\.removeItem\(at: file\)\s*\}/, 'the home school written there, and nothing else, or taken away', ['SharedHome.bytes(of: school)', 'names']],
  [LOCK_WIDGETS, /static let isThere: Bool = SharedPlace\.folder\(\) != nil/, 'nothing done in an app without the widgets (SharedPlace.folder() != nil)', ['SharedPlace.folder() != nil', 'true']],
  [LOCK_WIDGETS, /if isThere, SharedPlace\.put\(home\) \{\s*drawAnew\(\)\s*\}/, 'the home school told, and the widgets drawn anew where it is another', ['drawAnew()\n', '']],
  [LOCK_WIDGETS, /private static func drawAnew\(\) \{\s*if isThere \{\s*WidgetCenter\.shared\.reloadAllTimelines\(\)\s*\}\s*\}/, 'and the one place that asks iOS to (WidgetCenter.shared.reloadAllTimelines())', ['if isThere {', 'if true {']],
];
/** The same for the Home Screen's widget, the night map, and what the app leaves for it: [the file, the form as written, what it is, a change that breaks it]. */
const NIGHT_FORMS = [
  [SHARED_PLACE, "    static func schools() -> [SharedSchool] {\n        guard let folder = SharedPlace.folder() else {\n            return []\n        }\n        return SharedSchools.read(try? Data(contentsOf: SharedSchools.file(in: folder)))\n    }\n", "the saved schools read, for the editor of the Home Screen's widget", ["SharedSchools.file(in: folder)", "folder"]],
  [SHARED_PLACE, "    static func put(_ chosen: ChosenSchools) {\n        guard let folder = SharedPlace.folder() else {\n            return\n        }\n        let file: URL = SharedSchools.file(in: folder)\n        let next: Data = SharedSchools.bytes(of: chosen)\n        if (try? Data(contentsOf: file)) != next {\n            try? next.write(to: file, options: .atomic)\n        }\n    }\n", "the saved schools written, as SnowlightCore has them, and nothing else", ["SharedSchools.bytes(of: chosen)", "Data(names)"]],
  [SHARED_PLACE, "    static func asked() -> [HomeSchool] {\n        guard let folder = SharedPlace.folder() else {\n            return []\n        }\n        return SharedAsked.read(try? Data(contentsOf: SharedAsked.file(in: folder)), at: DeviceClock.wall())\n    }\n", "the schools a widget was asked for, read", ["SharedAsked.file(in: folder)", "folder"]],
  [SHARED_PLACE, "    static func kept(with school: HomeSchool) -> [HomeSchool]? {\n        guard let folder = SharedPlace.folder() else {\n            return nil\n        }\n        let files: [URL] = [SharedSchools.file(in: folder), SharedAsked.file(in: folder)]\n        let read: [Data?] = files.map { try? Data(contentsOf: $0) }\n        guard !zip(files, read).contains(where: { $1 == nil && FileManager.default.fileExists(atPath: $0.path) }) else {\n            return nil\n        }\n        let now: Int64 = DeviceClock.wall()\n        try? SharedAsked.bytes(read[1], with: school, at: now)?.write(to: files[1], options: .atomic)\n        return SharedSchools.read(read[0]).map { $0.school } + SharedAsked.read(read[1], at: now) + [school]\n    }\n", "whose copies stay, and none taken away where that does not read", ["$1 == nil && ", "$1 == nil && false && "]],
  [NIGHT_FILES, "    private static func folder() -> URL? {\n        SharedPlace.folder().map { NightGround.folder(in: $0) }\n    }\n", "SnowlightCore's one folder, in the shared one", ["NightGround.folder(in: $0)", "$0"]],
  [NIGHT_FILES, "    static func ground(of school: HomeSchool) -> NightGround? {\n        guard let folder = NightFiles.folder(),\n              let ground = NightGround.decode(try? Data(contentsOf: NightGround.file(of: school, in: folder))), ground.isOf(school) else {\n            return nil\n        }\n        return ground\n    }\n", "a school's ground read, and never another school's", ["ground.isOf(school)", "true"]],
  [NIGHT_FILES, "    static func picture(_ place: NightGround.Place, of ground: NightGround) -> Data? {\n        guard let folder = NightFiles.folder() else {\n            return nil\n        }\n        for scale in [3, 2] {\n            if let data = try? Data(contentsOf: ground.picture(place, scale: scale, in: folder)) {\n                return data\n            }\n        }\n        return nil\n    }\n", "a picture read, by the name SnowlightCore gives it", ["ground.picture(place, scale: scale, in: folder)", "folder"]],
  [NIGHT_FILES, "    static func has(_ place: NightGround.Place, of ground: NightGround, scale: Int) -> Bool {\n        guard let folder = NightFiles.folder() else {\n            return false\n        }\n        return FileManager.default.fileExists(atPath: ground.picture(place, scale: scale, in: folder).path)\n    }\n", "whether a picture is there", ["ground.picture(place, scale: scale, in: folder).path", "folder.path"]],
  [NIGHT_FILES, "    static func keep(_ ground: NightGround, of school: HomeSchool) {\n        guard let folder = NightFiles.folder(), let bytes = ground.bytes() else {\n            return\n        }\n        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)\n        try? bytes.write(to: NightGround.file(of: school, in: folder), options: .atomic)\n    }\n", "a school's ground written, by the name SnowlightCore gives it", ["bytes.write(to: NightGround.file(of: school, in: folder)", "bytes.write(to: folder"]],
  [NIGHT_FILES, "    static func keep(_ picture: Data, _ place: NightGround.Place, of ground: NightGround, scale: Int) {\n        if let folder = NightFiles.folder() {\n            try? picture.write(to: ground.picture(place, scale: scale, in: folder), options: .atomic)\n        }\n    }\n", "a picture written, by the name SnowlightCore gives it", ["picture.write(to: ground.picture(place, scale: scale, in: folder), options: .atomic)", "picture.write(to: ground.picture(place, scale: scale, in: folder), options: [])"]],
  [NIGHT_FILES, "    static func keepOnly(_ grounds: [NightGround], of schools: [HomeSchool], beams: Set<NightSize>, scale: Int) {\n        guard let folder = NightFiles.folder(),\n              let files = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) else {\n            return\n        }\n        let others: [HomeSchool] = SharedPlace.asked().filter { !schools.contains($0) }\n        let all: [NightGround] = grounds + NightFiles.unsaved(schools)\n        let maps: [URL] = all.flatMap { ground in NightSize.allCases.compactMap { ground.place($0) }.map { ground.picture($0, scale: scale, in: folder) } }\n        let low: [URL] = all.flatMap { ground in beams.compactMap { ground.beams($0) }.map { ground.picture($0, scale: scale, in: folder) } }\n        let pictures: [URL] = maps + low\n        let kept = Set((pictures + (schools + others).map { NightGround.file(of: $0, in: folder) }).map { $0.lastPathComponent })\n        for file in files where !kept.contains(file.lastPathComponent) {\n            try? FileManager.default.removeItem(at: file)\n        }\n    }\n", "every other file of that folder deleted, and nothing outside it", ["contentsOfDirectory(at: folder,", "contentsOfDirectory(at: folder.deletingLastPathComponent(),"]],
  [NIGHT_FILES, "    static func style(_ text: String) -> URL? {\n        let file: URL = NightGround.style(in: FileManager.default.temporaryDirectory)\n        return (try? Data(text.utf8).write(to: file, options: .atomic)).map { file }\n    }\n", "the map's style written where the phone keeps what is thrown away", ["FileManager.default.temporaryDirectory", "URL.documentsDirectory"]],
  [NIGHT_PICTURES, "        guard let style = MapStyles.night().flatMap({ NightFiles.style($0) }) else {\n            return nil\n        }\n", "the kit's own night style (MapStyles.night()), and no other", ["MapStyles.night()", "MapStyles.other()"]],
  [NIGHT_PICTURES, "        let options = MLNMapSnapshotOptions(\n            styleURL: style,\n", "the picture maker, which takes the style as a file alone, given that one (MLNMapSnapshotOptions(styleURL: style, ...))", ["styleURL: style,", "styleURL: nil,"]],
  [NIGHT_PICTURES, "        guard LockWidgets.isThere, inFront, online, !isDone, work == nil, points != nil, !records.isEmpty else {\n", "nothing drawn in an app without the widgets, or while it is not in front", ["LockWidgets.isThere, ", ""]],
  [LOCK_WIDGETS, "    static func drawnTheMap() {\n        drawAnew()\n    }\n", "the widgets drawn anew over a new map", ["static func drawnTheMap() {\n        drawAnew()", "static func drawnTheMap() {\n        _ = 0"]],
  [SHOWN, "    var choice: String {\n        drawnString\n    }\n", "a line of the widget's editor, which iOS draws and keeps", ["        drawnString\n", "        other\n"]],
  [WIDGET_HOME, "    func results() async throws -> [String] {\n        SharedPlace.lines().map { $0.choice }\n    }\n", "the lines of its editor, SnowlightCore's", ["SharedPlace.lines()", "others()"]],
  [SHARED_PLACE, "    static func school(_ line: String?) -> HomeSchool? {\n        guard let line, let folder = SharedPlace.folder() else {\n            return nil\n        }\n        let file: URL = SharedPicked.file(in: folder)\n        let kept: Data? = try? Data(contentsOf: file)\n        guard let school = SharedPicked.school(Data(line.utf8), of: SharedPlace.schools(), kept: kept) else {\n            return nil\n        }\n        try? SharedPicked.bytes(kept, Data(line.utf8), means: school)?.write(to: file, options: .atomic)\n        return school\n    }\n", "the school a chosen line means, kept for the widget", ["of: SharedPlace.schools()", "of: others"]],
  [WIDGET_HOME, "AppIntentConfiguration(kind: \"snowlight.home\", intent: NightChoice.self, provider: HomeProvider<NightChoice>())", "the night map: the name every widget from before the other looks has in iOS, with a school and a look to choose", ["NightChoice.self", "Other.self"]],
  [WIDGET_HOME, "        .configurationDisplayName(HomeLook.night.name.text)\n        .description(HomeLook.night.about.text)\n        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])\n        .contentMarginsDisabled()", "its name, what it shows and whose map it is, SnowlightCore's, and its three sizes", ["HomeLook.night.about.text", "Glance.about.text"]],
  [WIDGET_HOME, "struct NightChoice: WidgetConfigurationIntent, LookChoice {\n    static let title: LocalizedStringResource = \"School\"\n    static let first = HomeLook.night\n\n    @Parameter(title: \"School\", optionsProvider: SchoolLines())\n    var school: String?\n\n    @Parameter(title: \"Look\", optionsProvider: NightMapFirst())\n    var look: String?\n}\n", "what its editor asks for: with no look kept it is the night map", ["optionsProvider: NightMapFirst()", "optionsProvider: SnowHillFirst()"]],
  [WIDGET_HOME, "        guard !context.isPreview else {\n            return HomeEntry(date: homeMoment(DeviceClock.wall()), glance: Glance.example, scene: LookScene(example: choice.chosen, size(context), hasSchools: true))\n", "made-up data in the gallery, and there alone", ["!context.isPreview", "context.isPreview"]],
  [WIDGET_HOME, "        return Timeline(entries: entries(read, choice.chosen, context), policy: again.map { TimelineReloadPolicy.after($0) } ?? TimelineReloadPolicy.never)\n", "every face SnowlightCore made, and its word of when to ask again", ["entries(read, choice.chosen, context)", "[]"]],
  [WIDGET_HOME, "        return read.plan.entries.map { entry in\n            HomeEntry(date: homeMoment(entry.from), glance: entry.glance, scene: entry.glance.night.light == Night.Light.pick ? none : own)\n        }\n", "each face with its own moment", ["homeMoment(entry.from)", "homeMoment(0)"]],
  [WIDGET_HOME, "private func homeMoment(_ milliseconds: Int64) -> Date {\n    Date(timeIntervalSince1970: Double(milliseconds) * 0.001)\n}\n", "a moment SnowlightCore names, as iOS wants it", ["Date(timeIntervalSince1970: Double(milliseconds) * 0.001)", "Date()"]],
  [WIDGET_NIGHT, "        .accessibilityElement(children: .ignore)\n        .accessibilityLabel(entry.glance.nightSpoken.text)\n        .widgetURL(entry.glance.page)\n", "what VoiceOver says, whole, and a tap that opens its school in the app", ["entry.glance.page", "other"]],
  [WIDGET_NIGHT, "            if night.closed.contains(dot.school) {\n                lit.append((at: at, colors: NightColors.of(StatusKey.closed), isLate: false))\n            } else if night.delayed.contains(dot.school) {\n                lit.append((at: at, colors: NightColors.of(StatusKey.delayed), isLate: true))\n            } else {\n", "a school lit where SnowlightCore says it is posted, and nowhere else", ["night.closed.contains(dot.school)", "true"]],
  [NIGHT_FILES, "    static func picture(_ place: NightGround.Beams, of ground: NightGround) -> Data? {\n        guard let folder = NightFiles.folder() else {\n            return nil\n        }\n        for scale in [3, 2] {\n            if let data = try? Data(contentsOf: ground.picture(place, scale: scale, in: folder)) {\n                return data\n            }\n        }\n        return nil\n    }\n", "a picture of the light beams read, of that school's very ground", ["_ place: NightGround.Beams, of ground: NightGround) -> Data?", "_ place: Other, of ground: NightGround) -> Data?"]],
  [NIGHT_FILES, "    static func has(_ place: NightGround.Beams, of ground: NightGround, scale: Int) -> Bool {\n        guard let folder = NightFiles.folder() else {\n            return false\n        }\n        return FileManager.default.fileExists(atPath: ground.picture(place, scale: scale, in: folder).path)\n    }\n", "whether one of the light beams is there", ["_ place: NightGround.Beams, of ground: NightGround, scale: Int) -> Bool", "_ place: Other, of ground: NightGround, scale: Int) -> Bool"]],
  [NIGHT_FILES, "    static func keep(_ picture: Data, _ place: NightGround.Beams, of ground: NightGround, scale: Int) {\n        if let folder = NightFiles.folder() {\n            try? picture.write(to: ground.picture(place, scale: scale, in: folder), options: .atomic)\n        }\n    }\n", "one of the light beams written, by the name SnowlightCore gives it", ["_ picture: Data, _ place: NightGround.Beams", "_ picture: Data, _ place: Other"]],
  [SHARED_PLACE, "    static func beams() -> Set<NightSize> {\n        guard let folder = SharedPlace.folder() else {\n            return []\n        }\n        return SharedLooks.read(try? Data(contentsOf: SharedLooks.file(in: folder)))\n    }\n", "the sizes the light beams are in use in, read", ["SharedLooks.file(in: folder)", "folder"]],
  [SHARED_PLACE, "    static func put(beams: Set<NightSize>) {\n        guard let folder = SharedPlace.folder(), SharedPlace.beams() != beams else {\n            return\n        }\n        try? SharedLooks.bytes(of: beams).write(to: SharedLooks.file(in: folder), options: .atomic)\n    }\n", "those sizes written, a widget's word of its own look and nothing of a school", ["SharedLooks.bytes(of: beams)", "names"]],
  [LOCK_WIDGETS, "    static func beams() async -> Set<NightSize> {\n        let said: Set<NightSize> = isThere ? SharedPlace.beams() : []\n        guard !said.isEmpty else {\n            return []\n        }\n        let there: Set<NightSize>? = await withCheckedContinuation { continuation in\n            WidgetCenter.shared.getCurrentConfigurations { answer in\n                let sizes: [NightSize]? = (try? answer.get())?.compactMap { NightSize($0.family) }\n                continuation.resume(returning: sizes.map { Set($0) })\n            }\n        }\n        return there.map { said.intersection($0) } ?? said\n    }\n", "the sizes the light beams are drawn for: those a widget named that iOS still has", ["said.intersection($0)", "said"]],
  [LOCK_WIDGETS, "    init?(_ family: WidgetFamily) {\n", "a size as iOS names it", ["WidgetFamily", "Other"]],
  [NIGHT_PICTURES, "        for size in NightSize.allCases where sizes.contains(size) {\n", "the light beams drawn for the sizes in use alone", ["sizes.contains(size)", "true"]],
  [WIDGET_LOOKS, "AppIntentConfiguration(kind: \"snowlight.hill\", intent: HillChoice.self, provider: HomeProvider<HillChoice>()) { entry in\n            LookFace(entry: entry)\n        }\n        .configurationDisplayName(HomeLook.hill.name.text)\n        .description(HomeLook.hill.about.text)\n        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])\n        .contentMarginsDisabled()", "the look hill in the gallery: its own editor, the one provider, and SnowlightCore's name and line for it", ["HomeLook.hill.about.text", "Glance.about.text"]],
  [WIDGET_LOOKS, "struct HillChoice: WidgetConfigurationIntent, LookChoice {\n    static let title: LocalizedStringResource = \"School\"\n    static let first = HomeLook.hill\n\n    @Parameter(title: \"School\", optionsProvider: SchoolLines())\n    var school: String?\n\n    @Parameter(title: \"Look\", optionsProvider: SnowHillFirst())\n    var look: String?\n}\n", "what its editor asks for, with that look to begin with", ["optionsProvider: SnowHillFirst()", "optionsProvider: NightMapFirst()"]],
  [WIDGET_LOOKS, "AppIntentConfiguration(kind: \"snowlight.beams\", intent: BeamChoice.self, provider: HomeProvider<BeamChoice>()) { entry in\n            LookFace(entry: entry)\n        }\n        .configurationDisplayName(HomeLook.beams.name.text)\n        .description(HomeLook.beams.about.text)\n        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])\n        .contentMarginsDisabled()", "the look beams in the gallery: its own editor, the one provider, and SnowlightCore's name and line for it", ["HomeLook.beams.about.text", "Glance.about.text"]],
  [WIDGET_LOOKS, "struct BeamChoice: WidgetConfigurationIntent, LookChoice {\n    static let title: LocalizedStringResource = \"School\"\n    static let first = HomeLook.beams\n\n    @Parameter(title: \"School\", optionsProvider: SchoolLines())\n    var school: String?\n\n    @Parameter(title: \"Look\", optionsProvider: LightBeamsFirst())\n    var look: String?\n}\n", "what its editor asks for, with that look to begin with", ["optionsProvider: LightBeamsFirst()", "optionsProvider: NightMapFirst()"]],
  [WIDGET_LOOKS, "struct NightMapFirst: DynamicOptionsProvider {\n    func results() async throws -> [String] {\n        HomeLook.allCases.map { $0.name.choice }\n    }\n\n    func defaultResult() async -> String? {\n        HomeLook.night.name.choice\n    }\n}\n", "the looks in the editor's list, each by its own name, night to begin with", ["HomeLook.night.name.choice", "HomeLook.hill.name.choice"]],
  [WIDGET_LOOKS, "struct SnowHillFirst: DynamicOptionsProvider {\n    func results() async throws -> [String] {\n        HomeLook.allCases.map { $0.name.choice }\n    }\n\n    func defaultResult() async -> String? {\n        HomeLook.hill.name.choice\n    }\n}\n", "the looks in the editor's list, each by its own name, hill to begin with", ["HomeLook.hill.name.choice", "HomeLook.night.name.choice"]],
  [WIDGET_LOOKS, "struct LightBeamsFirst: DynamicOptionsProvider {\n    func results() async throws -> [String] {\n        HomeLook.allCases.map { $0.name.choice }\n    }\n\n    func defaultResult() async -> String? {\n        HomeLook.beams.name.choice\n    }\n}\n", "the looks in the editor's list, each by its own name, beams to begin with", ["HomeLook.beams.name.choice", "HomeLook.night.name.choice"]],
  [WIDGET_LOOKS, "    var chosen: HomeLook {\n        look.flatMap { HomeLook.chosen(Data($0.utf8)) } ?? Self.first\n    }\n", "the look chosen, or the one it was added with", ["?? Self.first", "?? HomeLook.night"]],
  [WIDGET_LOOKS, "        if look == HomeLook.beams {\n            sizes.insert(size)\n        }\n        SharedPlace.put(beams: sizes)\n", "the sizes of the light beams told to the app, that of the one that asks among them", ["sizes.insert(size)\n", "_ = size\n"]],
  [WIDGET_HILL, "        .accessibilityElement(children: .ignore)\n        .accessibilityLabel(entry.glance.nightSpoken.text)\n        .widgetURL(entry.glance.page)\n", "what VoiceOver says, whole, and a tap that opens its school in the app", ["entry.glance.page", "other"]],
  [WIDGET_BEAMS, "        .accessibilityElement(children: .ignore)\n        .accessibilityLabel(entry.glance.nightSpoken.text)\n        .widgetURL(entry.glance.page)\n", "what VoiceOver says, whole, and a tap that opens its school in the app", ["entry.glance.page", "other"]],
  [SHARED_PLACE, "    static func picture(of school: HomeSchool) -> Data? {\n        guard let folder = SharedPlace.folder() else {\n            return nil\n        }\n        return try? Data(contentsOf: SharedPictures.file(of: school, in: folder))\n    }\n", "a person's own picture of a school read", ["try? Data(contentsOf: SharedPictures.file(of: school, in: folder))", "nil"]],
  [SHARED_PLACE, "    static func put(picture: Data?, of school: HomeSchool) -> Bool {\n        guard let folder = SharedPlace.folder() else {\n            return false\n        }\n        let file: URL = SharedPictures.file(of: school, in: folder)\n        guard let bytes = picture else {\n            try? FileManager.default.removeItem(at: file)\n            return !FileManager.default.fileExists(atPath: file.path)\n        }\n        try? FileManager.default.createDirectory(at: SharedPictures.folder(in: folder), withIntermediateDirectories: true)\n        return (try? bytes.write(to: file, options: .atomic)) != nil\n    }\n", "and kept or taken away", ["bytes.write(to: file, options: .atomic)", "bytes.write(to: file)"]],
  [WIDGET_HILL, "HillScene(size, share: night.share, ", "the snowflake lit as far as SnowlightCore says", ["night.share", "1"]],
];
WIDGET_FORMS.push(...NIGHT_FORMS.map(([path, text, what, breaks]) => [path, asWritten(text), what, breaks]));
/** The clean samples hold them all, each file's in one. */
const nightForms = (path) => NIGHT_FORMS.filter(([file]) => file === path).map(([, text]) => text).join('\n');
/** What the group's file and the widget's Info.plist hold between their tags, whole. */
const WIDGET_GROUP_HOLDS = `com.apple.security.application-groups ${WIDGET_GROUP_NAME}`;
const WIDGET_PLIST_HOLDS = `NSExtension NSExtensionPointIdentifier com.apple.widgetkit-extension ${WIDGET_GROUP_KEY} ${WIDGET_GROUP_NAME}`;
/** The one line of project-widget.yml that brings the live card: it may be there, or not. */
const WIDGET_CARD_LINE = '  - project-card.yml';
/** project-widget.yml up to the widget's own target, whole but for its comments and that line. */
const WIDGET_APP_LINES = [
  'include:', '  - project.yml', 'name: SnowlightWithWidget', 'targets:', '  Snowlight:', '    dependencies:', '      - target: SnowlightWidget',
  '    settings:', '      base:', '        CODE_SIGN_ENTITLEMENTS: Widget/AppGroup.entitlements',
  '        INFOPLIST_FILE: Card/Opens.plist', '  SnowlightWidget:',
];
/** The live card's own file, up to its target's own lines. */
const CARD_APP_LINES = ['targets:', '  Snowlight:', '    dependencies:', '      - target: SnowlightCard', '  SnowlightCard:'];
/** What each bundle's privacy manifest says it asks of iOS, and why: the app and the card keep settings, the widget none. */
const PRIVACY_STORE = 'NSPrivacyAccessedAPICategoryUserDefaults';
const PRIVACY_HOLDS = 'NSPrivacyTracking NSPrivacyTrackingDomains NSPrivacyCollectedDataTypes NSPrivacyAccessedAPITypes';
const PRIVACY_STORE_HOLDS = ` NSPrivacyAccessedAPIType ${PRIVACY_STORE} NSPrivacyAccessedAPITypeReasons CA92.1`;
const PRIVACY_CLOCK_HOLDS = ' NSPrivacyAccessedAPIType NSPrivacyAccessedAPICategorySystemBootTime NSPrivacyAccessedAPITypeReasons 35F9.1';
/** What alerts and friends have the app's server keep: linked to a phone or a person's name in a group, for what the app does alone, never to track. */
const PRIVACY_SENT = ['DeviceID', 'UserID', 'GameplayContent', 'OtherDataTypes']
  .map((kind) => ` NSPrivacyCollectedDataType NSPrivacyCollectedDataType${kind} NSPrivacyCollectedDataTypeLinked NSPrivacyCollectedDataTypeTracking NSPrivacyCollectedDataTypePurposes NSPrivacyCollectedDataTypePurposeAppFunctionality`).join('');
const PRIVACY_FILES = [
  [`${APP}PrivacyInfo.xcprivacy`, PRIVACY_HOLDS.replace(' NSPrivacyAccessedAPITypes', `${PRIVACY_SENT} NSPrivacyAccessedAPITypes`) + PRIVACY_STORE_HOLDS + PRIVACY_CLOCK_HOLDS],
  [`${CARD}PrivacyInfo.xcprivacy`, PRIVACY_HOLDS + PRIVACY_STORE_HOLDS + PRIVACY_CLOCK_HOLDS],
  [WIDGET_PRIVACY, PRIVACY_HOLDS + PRIVACY_CLOCK_HOLDS],
];
const WIDGET_NAMES = /(?<![A-Za-z0-9_])(?:Widget(?:Kit|Center|Bundle|Family)|TimelineProvider|forSecurityApplicationGroupIdentifier)(?![A-Za-z0-9_])/;
/** What names either extension in a project file. */
const WIDGET_IN_PROJECT = /widget|project-alerts|SNOWLIGHT_PUSH|LiveActivities|SnowlightCard|project-card|Card\/|URLTypes|app-extension|application-groups|CODE_SIGN_ENTITLEMENTS/i;

/**
 * (k) What the app sends, and what it keeps to be able to (alerts and friends). Six files hold it, and each piece of them
 * that can reach the network, the Keychain, iOS's own word on an age or an address is held here whole, as it is written but
 * for its comments: [the file, the piece, what it is, changes that break it]. Outside these pieces the files name none of it,
 * and no other file names any of it at all. A change to one of them is a change here too, with its reason.
 */
const SERVER_FETCHER = `${NET_DIR}ServerFetcher.swift`;
const PHONE_KEYS = 'ios/SnowlightKit/Sources/SnowlightKit/Shell/PhoneKeys.swift';
const AGE_SHEET = 'ios/SnowlightKit/Sources/SnowlightKit/Age/AgeSheet.swift';
const AGE_WAIT = 'ios/SnowlightKit/Sources/SnowlightKit/Age/AgeWait.swift';
const SERVER_ADDRESS = 'ios/SnowlightCore/Sources/SnowlightCore/Files/ServerAddress.swift';
const JOIN_LINK = 'ios/SnowlightCore/Sources/SnowlightCore/Files/JoinLink.swift';
const INVITE_LINK = 'ios/SnowlightCore/Sources/SnowlightCore/Files/InviteLink.swift';
/** Where a mail to us goes, the one address any file may hold, and that file alone (rules core.link, signing.email). */
const OUR_MAIL = ['hello', 'snowlightmap.com'].join('@');
const ALERTS_KIT = 'ios/SnowlightKit/Sources/SnowlightKit/Alerts/';
const ALERT_SCHOOL = `${ALERTS_KIT}NoticeSchool.swift`;
const PHONE_NOTICES = `${ALERTS_KIT}PhoneNotices.swift`;
const ALERTS_DESK = `${ALERTS_KIT}AlertsDesk.swift`;
const STORM_CARDS = `${ALERTS_KIT}StormCards.swift`;
const STORM_ATTRIBUTES = `${ALERTS_KIT}StormAttributes.swift`;
/** Who else names a Live Activity: the widget part, which draws one, and the debug tour, which starts one for a picture. */
const STORM_OTHERS = ['ios/Widget/StormCard.swift', STORM_ATTRIBUTES, 'ios/SnowlightKit/Sources/SnowlightKit/Tour/TourAlerts.swift'];
/** The debug tour's one file that shows a notice, for its picture. */
const TOUR_ALERTS = STORM_OTHERS[2];
/** The rule of each. */
const SENT_RULES = new Map([[ALERT_SCHOOL, 'alerts.notices'], [PHONE_NOTICES, 'alerts.notices'], [ALERTS_DESK, 'alerts.desk'], [STORM_CARDS, 'alerts.storm'], [STORM_ATTRIBUTES, 'alerts.storm'], [SERVER_FETCHER, 'net.server'], [PHONE_KEYS, 'phone.keys'], [AGE_SHEET, 'phone.age'], [AGE_WAIT, 'phone.age'], [SERVER_ADDRESS, 'core.server'], [JOIN_LINK, 'core.card'], [INVITE_LINK, 'core.card']]);
/** The kit's two folders that may send a call and hold a key: the alerts and the friends. */
const SENDERS = ['ios/SnowlightKit/Sources/SnowlightKit/Alerts/', 'ios/SnowlightKit/Sources/SnowlightKit/Friends/'];
const SENT_TEXTS = [
  [SERVER_FETCHER, "    static let shared = ServerFetcher()\n\n    private let session: URLSession\n", "the one there is, and its one session", [["private let session", "var session"]]],
  [SERVER_FETCHER, "    init() {\n        let configuration = URLSessionConfiguration.ephemeral\n        configuration.urlCache = nil\n        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData\n        configuration.httpCookieStorage = nil\n        configuration.httpCookieAcceptPolicy = .never\n        configuration.httpShouldSetCookies = false\n        configuration.urlCredentialStorage = nil\n        session = URLSession(configuration: configuration, delegate: NoRedirect(), delegateQueue: nil)\n    }\n", "a session that keeps nothing, with no cookie, credential or cache, and that follows no redirect", [["        configuration.httpCookieStorage = nil\n", ""], ["delegate: NoRedirect()", "delegate: nil"], [".ephemeral", ".default"], ["        configuration.urlCredentialStorage = nil\n", ""]]],
  [SERVER_FETCHER, "    deinit {\n        session.invalidateAndCancel()\n    }\n", "its end", [["invalidateAndCancel", "finishTasksAndInvalidate"]]],
  [SERVER_FETCHER, "    func send(_ call: ServerCall) async -> ServerAnswer {\n        #if DEBUG\n        guard TourPlan.ofThisLaunch == nil else {\n            return ServerAnswer.unreachable\n        }\n        #endif\n        let seconds: Double = 20\n        let address = call.address\n        var request = URLRequest(url: address, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: seconds)\n        request.httpShouldHandleCookies = false\n        request.httpMethod = ServerFetcher.word(for: call.method)\n        request.setValue(\"Snowlight\", forHTTPHeaderField: \"User-Agent\")\n        request.setValue(\"en\", forHTTPHeaderField: \"Accept-Language\")\n        if let body = call.body {\n            request.setValue(\"application/json\", forHTTPHeaderField: \"Content-Type\")\n            request.httpBody = body\n        }\n        if let key = call.key {\n            guard let letters = String(data: key, encoding: .utf8) else {\n                return ServerAnswer.unreachable\n            }\n            request.setValue(\"Bearer \" + letters, forHTTPHeaderField: \"Authorization\")\n        }\n        let asked = request\n        let session = self.session\n        return await withTaskGroup(of: ServerAnswer.self) { group in\n            group.addTask {\n                guard let reply = try? await session.data(for: asked), let answer = reply.1 as? HTTPURLResponse else {\n                    return ServerAnswer.unreachable\n                }\n                return ServerFetcher.answer(answer.statusCode, reply.0)\n            }\n            group.addTask {\n                try? await Task.sleep(for: .seconds(seconds))\n                return ServerAnswer.unreachable\n            }\n            let first = await group.next() ?? ServerAnswer.unreachable\n            group.cancelAll()\n            return first\n        }\n    }\n", "one call of SnowlightCore's sent once as it is, with this app's own two headers, its body and its key, and none on a launch of the picture tour", [["TourPlan.ofThisLaunch == nil", "true"], ["let address = call.address", "let address = other.address"], ["        request.httpShouldHandleCookies = false\n", ""], ["call.key", "call.key ?? other"], ["\"Bearer \" + letters", "\"Bearer \" + letters + name"], ["\"Accept-Language\")\n", "\"Accept-Language\")\n        request.setValue(name, forHTTPHeaderField: \"User-Agent\")\n"], ["let seconds: Double = 20", "let seconds: Double = 90"]]],
  [SERVER_FETCHER, "    private static func answer(_ status: Int, _ body: Data) -> ServerAnswer {\n        guard body.count <= 65_536, !(300..<400).contains(status) else {\n            return ServerAnswer.unreachable\n        }\n        if (200..<300).contains(status) {\n            return ServerAnswer.ok(body)\n        }\n        return ServerAnswer.refused(status, String(data: body, encoding: .utf8) ?? \"\")\n    }\n", "an answer that is no page of a network that asks for a sign-in", [[", !(300..<400).contains(status)", ""], ["65_536", "65_536_000"]]],
  [SERVER_FETCHER, "    private static func word(for method: ServerCall.Method) -> String {\n        switch method {\n        case .get:\n            return \"GET\"\n        case .post:\n            return \"POST\"\n        case .put:\n            return \"PUT\"\n        case .delete:\n            return \"DELETE\"\n        }\n    }\n", "the four methods", [["return \"DELETE\"", "return \"GET\""]]],
  [SERVER_FETCHER, "private final class NoRedirect: NSObject, URLSessionTaskDelegate {\n    func urlSession(\n        _ session: URLSession,\n        task: URLSessionTask,\n        willPerformHTTPRedirection response: HTTPURLResponse,\n        newRequest request: URLRequest,\n        completionHandler: @escaping @Sendable (URLRequest?) -> Void\n    ) {\n        completionHandler(nil)\n    }\n}\n", "the refusal of every redirect", [["completionHandler(nil)", "completionHandler(request)"]]],
  [PHONE_KEYS, "    func read() -> Data? {\n        PhoneKey.forgetTheLastInstalls()\n        var asked = place\n        asked[kSecReturnData] = true\n        asked[kSecMatchLimit] = kSecMatchLimitOne\n        var found: CFTypeRef?\n        guard SecItemCopyMatching(asked as CFDictionary, &found) == errSecSuccess else {\n            return nil\n        }\n        return found as? Data\n    }\n", "a key read, once those of an install before this one are gone", [["        PhoneKey.forgetTheLastInstalls()\n", ""]]],
  [PHONE_KEYS, "    func keep(_ key: Data) -> Bool {\n        PhoneKey.forgetTheLastInstalls()\n        SecItemDelete(place as CFDictionary)\n        var item = place\n        item[kSecValueData] = key\n        item[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly\n        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess\n    }\n", "a key kept on this device alone, or not at all", [["AfterFirstUnlockThisDeviceOnly", "AfterFirstUnlock"], ["nil) == errSecSuccess", "nil) != errSecParam"]]],
  [PHONE_KEYS, "    func forget() {\n        SecItemDelete(place as CFDictionary)\n    }\n", "a key forgotten", [["    func forget() {\n        SecItemDelete(place", "    func forget() {\n        SecItemDelete(other"]]],
  [PHONE_KEYS, "    static func made() -> Data {\n        ServerKey.letters(of: Data((0..<32).map { _ in UInt8.random(in: UInt8.min...UInt8.max) }))\n    }\n", "a friend's key, 32 random bytes", [["0..<32", "0..<4"]]],
  [PHONE_KEYS, "    private var place: [CFString: Any] {\n        [kSecClass: kSecClassGenericPassword, kSecAttrService: \"snowlight\", kSecAttrAccount: self == PhoneKey.phone ? \"phone\" : \"friends\"]\n    }\n", "the app's own two places in the Keychain", [["\"snowlight\"", "\"snowlight\", kSecAttrSynchronizable: true"]]],
  [PHONE_KEYS, "    private static func forgetTheLastInstalls() {\n        let store: UserDefaults = .standard\n        guard InstallMark.isFresh(store) else {\n            return\n        }\n        for key in PhoneKey.allCases {\n            key.forget()\n        }\n        InstallMark.set(in: store)\n    }\n", "both forgotten on a fresh install, which is then marked", [["            key.forget()\n", "            _ = key\n"]]],
  [AGE_SHEET, "struct PhonesAge: AgeTool {\n    let request: DeclaredAgeRangeAction\n\n    @MainActor func ask() async -> AgeAnswer {\n        guard let response = try? await request(ageGates: AgeAnswer.least) else {\n            return AgeAnswer.unknown\n        }\n        switch response {\n        case .sharing(let range):\n            return AgeAnswer(from: range.lowerBound, to: range.upperBound)\n        case .declinedSharing:\n            return AgeAnswer.unknown\n        @unknown default:\n            return AgeAnswer.unknown\n        }\n    }\n}\n", "iOS asked whether someone is 13 or older, and nothing else", [["ageGates: AgeAnswer.least", "ageGates: 13, 16, 18"]]],
  [AGE_SHEET, "@MainActor enum Ages {\n    static var answer: AgeAnswer {\n        AgeAnswer.kept(in: store)\n    }\n\n    static func keep(_ answer: AgeAnswer) {\n        answer.keep(in: store)\n    }\n\n    private static let store: UserDefaults = .standard\n}\n", "the answer kept, yes or no", [["answer.keep(in: store)", "store.set(answer)"]]],
  [AGE_SHEET, "    @Environment(\\.requestAgeRange) private var request\n", "iOS's own question, held by the one view that asks", [["private var request", "var request"]]],
  [AGE_SHEET, "    private func ask() async {\n        guard Ages.answer == AgeAnswer.unknown else {\n            end(Ages.answer)\n            return\n        }\n        talk = AgeTalk()\n        guard let asked = tool else {\n            go(on: talk.hear(phone: AgeAnswer.unknown))\n            return\n        }\n        let wait = AgeWait()\n        Task {\n            let answer: AgeAnswer = await asked.ask()\n            go(on: talk.hear(phone: answer))\n        }\n        while talk.isWaiting {\n            guard (try? await Task.sleep(for: Duration.milliseconds(AgeTalk.quarterMs))) != nil else {\n                return\n            }\n            go(on: talk.waited(isCovered: wait.isCovered))\n        }\n    }\n", "nobody asked twice, iOS before the app, and iOS heard however late it answers", [["        guard Ages.answer == AgeAnswer.unknown else {\n            end(Ages.answer)\n            return\n        }\n", ""], ["go(on: talk.hear(phone: answer))", "_ = answer"]]],
  [AGE_SHEET, "    private func go(on step: AgeTalk.Step) {\n        switch step {\n        case .nothing:\n            break\n        case .opens:\n            question = AgeQuestion(at: DeviceClock.wall(), zone: DeviceClock.zone())\n            if question == nil {\n                go(on: talk.gone())\n            } else {\n                showsQuestion = true\n            }\n        case .closes:\n            showsQuestion = false\n        case .tells(let answer):\n            end(answer)\n        }\n    }\n", "each step of the question done, and an answer told with it gone", [["        case .tells(let answer):\n            end(answer)\n", "        case .tells:\n            break\n"]]],
  [AGE_SHEET, "    private var tool: (any AgeTool)? {\n        #if DEBUG\n        guard TourPlan.ofThisLaunch == nil else {\n            return TourAge.tool\n        }\n        #endif\n        return PhonesAge(request: request)\n    }\n", "iOS itself asked by every build but a launch of the debug tour", [["        #if DEBUG\n", ""]]],
  [AGE_WAIT, "@MainActor struct AgeWait {\n    private let before: Int = AgeWait.depth\n\n    var isCovered: Bool {\n        AgeWait.depth > before || UIApplication.shared.applicationState != UIApplication.State.active\n    }\n\n    private static var depth: Int {\n        let scenes: [UIWindowScene] = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }\n        var top: UIViewController? = scenes.compactMap(\\.keyWindow).first?.rootViewController\n        var count: Int = 0\n        while let next = top?.presentedViewController {\n            top = next\n            count += 1\n        }\n        return count\n    }\n}\n", "whether something of iOS's stands over the app, and nothing else read of it", [["AgeWait.depth > before || ", ""], ["UIApplication.State.active", "UIApplication.State.background"]]],
  [AGE_SHEET, "    private func end(_ answer: AgeAnswer) {\n        Ages.keep(answer)\n        isAsking = false\n        done(answer)\n    }\n", "the answer kept before it is told", [["        Ages.keep(answer)\n", ""]]],
  [SERVER_ADDRESS, "private let serverRoot = \"https://snowlight-api.claudette-speaking.workers.dev/v1/\"\n", "the one server", [["snowlight-api.claudette-speaking", "other"]]],
  [SERVER_ADDRESS, "    private init?(_ method: Method, _ path: String, body: Data? = nil, key: Data? = nil) {\n        guard let address = URL(string: serverRoot + path) else {\n            return nil\n        }\n        self.method = method\n        self.address = address\n        self.body = body\n        self.key = key\n    }\n", "an address made below that root alone", [["URL(string: serverRoot + path)", "URL(string: path)"], ["private init?", "public init?"]]],
  [SERVER_ADDRESS, "    static func phoneNew(_ body: Data) -> ServerCall? {\n        return ServerCall(.post, \"phones\", body: body)\n    }\n\n    static func phoneChange(_ body: Data, key: Data) -> ServerCall? {\n        guard isPhoneKey(key) else {\n            return nil\n        }\n        return ServerCall(.put, \"phones/me\", body: body, key: key)\n    }\n\n    static func phoneGone(key: Data) -> ServerCall? {\n        guard isPhoneKey(key) else {\n            return nil\n        }\n        return ServerCall(.delete, \"phones/me\", key: key)\n    }\n\n\n    static func friendsNew(_ body: Data, key: Data) -> ServerCall? {\n        return friends(.post, \"friends\", body: body, key: key)\n    }\n\n    static func friendsJoin(_ body: Data, key: Data) -> ServerCall? {\n        return friends(.post, \"friends/join\", body: body, key: key)\n    }\n\n    static func friends(on day: LiveDay, key: Data) -> ServerCall? {\n        return friends(.get, \"friends?day=\" + day.text, body: nil, key: key)\n    }\n\n    static func friendsMe(_ body: Data, key: Data) -> ServerCall? {\n        return friends(.put, \"friends/me\", body: body, key: key)\n    }\n\n    static func friendsName(_ body: Data, key: Data) -> ServerCall? {\n        return friends(.put, \"friends/name\", body: body, key: key)\n    }\n\n    static func friendsLook(_ body: Data, key: Data) -> ServerCall? {\n        return friends(.post, \"friends/look\", body: body, key: key)\n    }\n\n    static func friendsCode(key: Data) -> ServerCall? {\n        return friends(.post, \"friends/code\", body: nil, key: key)\n    }\n\n    static func friendsRemove(_ ref: String, key: Data) -> ServerCall? {\n        guard isFriendRef(ref) else {\n            return nil\n        }\n        return friends(.delete, \"friends/members/\" + ref, body: nil, key: key)\n    }\n\n    static func friendsLeave(key: Data) -> ServerCall? {\n        return friends(.delete, \"friends/me\", body: nil, key: key)\n    }\n\n    private static func friends(_ method: Method, _ path: String, body: Data?, key: Data) -> ServerCall? {\n        guard isFriendKey(key) else {\n            return nil\n        }\n        return ServerCall(method, path, body: body, key: key)\n    }\n", "the calls there are", [["\"phones\", body: body", "\"phones?from=app\", body: body"], ["        guard isFriendRef(ref) else {\n            return nil\n        }\n", ""], ["        guard isFriendKey(key) else {\n            return nil\n        }\n", ""], ["\"friends/look\"", "\"events\""]]],
  [SERVER_ADDRESS, "    public init?(_ body: Data) {\n        guard let fields = JSONValue.read(body)?.fields, case .string(let error)? = fields[\"error\"] else {\n            return nil\n        }\n        self.error = error\n        retryAfter = ServerRefusal.whole(fields[\"retry_after\"]).map { Int64($0) }\n        if case .array(let names)? = fields[\"free\"] {\n            free = names.compactMap { name in\n                guard case .string(let text) = name else {\n                    return nil\n                }\n                return text\n            }\n        } else {\n            free = []\n        }\n    }\n", "what the server says when it refuses", [["\"error\"", "\"message\""]]],
  [SERVER_ADDRESS, "func isPhoneKey(_ key: Data) -> Bool {\n    let bytes = [UInt8](key)\n    return bytes.count == 66 && bytes[22] == 0x2E && bytes[..<22].allSatisfy(isKeyLetter) && bytes[23...].allSatisfy(isKeyLetter)\n}\n", "the form of a phone's key", [["bytes.count == 66 && ", ""]]],
  [SERVER_ADDRESS, "func isFriendKey(_ key: Data) -> Bool {\n    return key.count == 43 && key.allSatisfy(isKeyLetter)\n}\n", "the form of a friend's key", [["key.count == 43 && ", ""]]],
  [SERVER_ADDRESS, "func isFriendRef(_ text: String) -> Bool {\n    let letters = Array(\"23456789bcdfghjkmnpqrstvwxyz\".utf8)\n    let bytes = Array(text.utf8)\n    return bytes.count == 6 && bytes.allSatisfy { letters.contains($0) }\n}\n", "the form of the server's name for a friend", [["bytes.count == 6 && ", ""]]],
  [JOIN_LINK, "private let joinPage = \"snowlight://join/\"\n", "the address of an invitation in the app", [["snowlight://join/", "https://join/"]]],
  [JOIN_LINK, "    init?(opened text: String) {\n        guard text.hasPrefix(joinPage) else {\n            return nil\n        }\n        let parts = text.dropFirst(joinPage.count).split(separator: \".\", omittingEmptySubsequences: false).map { String($0) }\n        guard parts.count == 2, isGroupCode(parts[0]), let id = parseSchoolId(parts[1]), id == parts[1] else {\n            return nil\n        }\n        code = parts[0]\n        school = HomeSchool(id: id)\n    }\n", "an invitation taken only in its one form", [["isGroupCode(parts[0]), ", ""], ["parts.count == 2, ", ""]]],
  [JOIN_LINK, "func isGroupCode(_ text: String) -> Bool {\n    let letters = Array(\"23456789BCDFGHJKMNPQRSTVWXYZ\".utf8)\n    let bytes = Array(text.utf8)\n    return bytes.count == 12 && bytes.allSatisfy { letters.contains($0) }\n}\n", "the form of a group's code", [["bytes.count == 12 && ", ""]]],
  [INVITE_LINK, "private let invitePage = \"https://snowlightmap.com/join/#\"\n", "the site's page of an invitation", [["snowlightmap.com/join/#", "example.com/join/#"], ["/join/#", "/join/?code="]]],
  [INVITE_LINK, `let reportAddress = "${OUR_MAIL}"\nprivate let reportMail = "mailto:" + reportAddress + "?subject=Report%20a%20friend&body=Code%3A%20"\n`, "the mail that reports somebody, to us", [["mailto:", "sms:"]]],
  [INVITE_LINK, "    init?(code: String, school id: String) {\n        guard isGroupCode(code), isSchoolId(id) else {\n            return nil\n        }\n        text = invitePage + code + \".\" + id\n    }\n", "an invitation of a code and a school's id alone", [["isGroupCode(code), ", ""]]],
  [INVITE_LINK, "    init?(ref: String) {\n        guard isFriendRef(ref), let address = URL(string: reportMail + ref) else {\n            return nil\n        }\n        self.address = address\n    }\n", "a report by the server's name for a person alone", [["isFriendRef(ref), ", ""], ["reportMail + ref", "ref"]]],
  // The alerts and the storm card.
  [ALERT_SCHOOL, "enum NoticeSchool {\n    static func of(_ content: UNNotificationContent) -> HomeSchool? {\n        guard JSONSerialization.isValidJSONObject(content.userInfo), let body = try? JSONSerialization.data(withJSONObject: content.userInfo) else {\n            return nil\n        }\n        return PhoneAlert(body)?.school\n    }\n}\n", "an alert's school read, and nothing put beside its words", [["return PhoneAlert(body)?.school", "return nil"]]],
  [PHONE_NOTICES, "@MainActor\nenum PhoneNotices {\n    static func ask() async -> Bool {\n        (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) == true\n    }\n\n    static func isAllowed() async -> Bool? {\n        let word: UNAuthorizationStatus = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus\n        switch word {\n        case .notDetermined:\n            return nil\n        case .denied:\n            return false\n        default:\n            return true\n        }\n    }\n\n    static func register() {\n        UIApplication.shared.registerForRemoteNotifications()\n    }\n\n    static func unregister() {\n        UIApplication.shared.unregisterForRemoteNotifications()\n    }\n\n    static func name() {\n        let school = UNNotificationCategory(\n            identifier: \"SCHOOL\", actions: [], intentIdentifiers: [], hiddenPreviewsBodyPlaceholder: giveNoticeName(AlertsModel.hidden), options: []\n        )\n        UNUserNotificationCenter.current().setNotificationCategories([school])\n    }\n}\n", "what alerts ask of iOS: leave to show them, with no number on the app's icon, Apple's address, and the words of a hidden one", [["options: [.alert, .sound]", "options: [.alert, .sound, .badge]"], ["\"SCHOOL\"", "\"OTHER\""], ["unregisterForRemoteNotifications", "registerForRemoteNotifications"]]],
  [PHONE_NOTICES, "public final class SnowlightPhone: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {\n    public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {\n        UNUserNotificationCenter.current().delegate = self\n        AlertsDesk.shared.wake()\n        return true\n    }\n\n    public func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {\n        AlertsDesk.shared.hear(address: deviceToken)\n    }\n\n    public func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: any Error) {\n        AlertsDesk.shared.hear(address: nil)\n    }\n\n    public func userNotificationCenter(\n        _ center: UNUserNotificationCenter, willPresent notification: UNNotification,\n        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void\n    ) {\n        guard NoticeSchool.of(notification.request.content) != nil else {\n            completionHandler([])\n            return\n        }\n        AlertsDesk.shared.cameIn()\n        completionHandler([.banner, .list, .sound])\n    }\n\n    public func userNotificationCenter(\n        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void\n    ) {\n        if let school = NoticeSchool.of(response.notification.request.content) {\n            AlertsDesk.shared.open(school)\n        }\n        completionHandler()\n    }\n}\n", "what iOS tells the app of its alerts: its address, one that comes while the app is open, and one that is tapped", [["completionHandler([])", "completionHandler([.banner])"], ["        AlertsDesk.shared.cameIn()\n", ""]]],
  [STORM_CARDS, "@MainActor\nenum StormCards {\n    private static var isOn = false\n    private static var watching: [Task<Void, Never>] = []\n\n    static var start: Data? {\n        ActivityAuthorizationInfo().areActivitiesEnabled ? Activity<StormMorning>.pushToStartToken : nil\n    }\n\n    static func set(isOn next: Bool) {\n        isOn = next\n        tidy()\n    }\n\n    static func watch(_ changed: @escaping @MainActor () -> Void) {\n        guard watching.isEmpty else {\n            return\n        }\n        watching = [\n            Task {\n                for await _ in Activity<StormMorning>.pushToStartTokenUpdates {\n                    changed()\n                }\n            },\n            Task {\n                for await _ in Activity<StormMorning>.activityUpdates {\n                    tidy()\n                }\n            },\n        ]\n    }\n\n    private static func tidy() {\n        let there: [Activity<StormMorning>] = Activity<StormMorning>.activities\n        let shown: [StormMorning.Shown] = there.map { one in\n            StormMorning.Shown(one.attributes, one.content.state, isThere: one.activityState == ActivityState.active || one.activityState == ActivityState.stale)\n        }\n        for at in StormMorning.extra(shown, isOn: isOn) {\n            let one = there[at]\n            Task {\n                await one.end(nil, dismissalPolicy: ActivityUIDismissalPolicy.immediate)\n            }\n        }\n    }\n}\n", "the storm cards on this phone: Apple's address to start one, and those ended that should not be there; none is started", [["StormMorning.extra(shown, isOn: isOn)", "there.indices"], ["ActivityAuthorizationInfo().areActivitiesEnabled ? ", "true ? "]]],
  [STORM_ATTRIBUTES, "extension StormMorning: @retroactive ActivityAttributes {}\n", "the storm card as iOS knows it, by its one name", [["extension StormMorning", "extension Other"]]],
  [ALERTS_DESK, "    private let store: UserDefaults = .standard\n", "the settings store, for the choices and what was sent", [["private let store", "let store"]]],
  [ALERTS_DESK, "    private static var isReal: Bool {\n        #if DEBUG\n        return TourPlan.ofThisLaunch == nil && ThisApp.hasAlerts\n        #else\n        return ThisApp.hasAlerts\n        #endif\n    }\n", "nothing asked and nothing sent by an app built without alerts, nor by the tour", [["return TourPlan.ofThisLaunch == nil && ThisApp.hasAlerts", "return true"]]],
  [ALERTS_DESK, "    func turnOn(_ age: AgeAnswer) {\n        guard AlertsDesk.isReal, age != AgeAnswer.unknown else {\n            return\n        }\n        hasAsked = true\n        guard age == AgeAnswer.old else {\n            if book.isOn {\n                stop()\n            }\n            say()\n            return\n        }\n        guard !isAsking else {\n            return\n        }\n        isAsking = true\n        say()\n        Task {\n            await askAll()\n            isAsking = false\n            keep()\n        }\n    }\n", "alerts turned on only by somebody found old enough", [["age == AgeAnswer.old", "age != AgeAnswer.young"]]],
  [ALERTS_DESK, "    private func askAll() async {\n        let allowed: Bool = await PhoneNotices.ask()\n        isAllowed = allowed\n        guard allowed, Ages.answer == AgeAnswer.old else {\n            return\n        }\n        book.turnOn()\n        book.hear(start: StormCards.start)\n        hasNoAddress = false\n        PhoneNotices.register()\n        for _ in 0..<60 where book.isOn && !book.hasAddress && !hasNoAddress {\n            try? await Task.sleep(for: Duration.milliseconds(250))\n        }\n        await sendAll()\n        while isSending {\n            try? await Task.sleep(for: Duration.milliseconds(100))\n        }\n        if book.isNew {\n            book.giveUp()\n        }\n        if !book.isOn {\n            PhoneNotices.unregister()\n        }\n    }\n", "iOS's own question before Apple's address, and that before the server, and nothing for somebody found too young meanwhile", [["allowed, Ages.answer == AgeAnswer.old", "Ages.answer == AgeAnswer.old"], ["allowed, Ages.answer == AgeAnswer.old", "allowed"]]],
  [ALERTS_DESK, "    private func send() {\n        guard AlertsDesk.isReal else {\n            return\n        }\n        soon?.cancel()\n        soon = nil\n        Task {\n            await sendAll()\n        }\n    }\n", "what goes to the server only where alerts are", [["        guard AlertsDesk.isReal else {\n            return\n        }\n", ""]]],
  [ALERTS_DESK, "    private func send(_ call: ServerCall) async {\n        let answer: PhoneBook.Reply = await AlertsDesk.reply(to: call)\n        switch book.hear(answer, to: call, at: DeviceClock.wall()) {\n        case .stays:\n            break\n        case .goes:\n            PhoneKey.phone.forget()\n        case .isNow(let key):\n            if !PhoneKey.phone.keep(key) {\n                book.giveUp()\n                if let gone = PhoneBook.gone(key: key) {\n                    _ = await ServerFetcher.shared.send(gone)\n                }\n            }\n        }\n        keep()\n    }\n", "a key kept or forgotten as the server answers, and a phone the server was told to forget where it cannot be kept", [["            PhoneKey.phone.forget()\n", "            break\n"], ["_ = await ServerFetcher.shared.send(gone)", "_ = gone"]]],
  // The end of them.
];
const SENT_FORMS = SENT_TEXTS.map(([path, text, what]) => [path, asWritten(text), what]);
const sentSpans = (path, swift) => formSpans(swift.uncommented, SENT_FORMS.filter(([file]) => file === path).map((one) => one[1]));
/** Names that one file may use, in its pieces: [the file, its names, the import that brings them, a sample]. */
const SENT_NAMES = [
  [SERVER_FETCHER, /(?<![A-Za-z0-9_])(?:request|asked|session|setValue|httpMethod|httpBody|addValue|contentsOf)(?![A-Za-z0-9_])/, null, null],
  [PHONE_KEYS, /(?<![A-Za-z0-9_])(?:k?Sec[A-Z][A-Za-z0-9_]*|errSec[A-Za-z0-9_]*|Security)(?![A-Za-z0-9_])/, 'Security', 'let all = SecItemCopyMatching(asked, nil)'],
  [AGE_SHEET, /(?<![A-Za-z0-9_])(?:DeclaredAgeRange[A-Za-z0-9_]*|AgeRangeService|requestAgeRange|Ages\s*\.\s*keep)(?![A-Za-z0-9_])/, 'DeclaredAgeRange', 'let answer = try await AgeRangeService.shared.requestAgeRange(ageGates: 13)'],
  [SERVER_ADDRESS, /(?<![A-Za-z0-9_])(?:serverRoot|URL\s*(?:\.\s*init\s*)?\()/, null, null],
  [JOIN_LINK, /(?<![A-Za-z0-9_])(?:joinPage|URL\s*(?:\.\s*init\s*)?\()/, null, null],
  [INVITE_LINK, /(?<![A-Za-z0-9_])(?:invitePage|reportMail|URL\s*(?:\.\s*init\s*)?\()/, null, null],
  [PHONE_NOTICES, /(?<![A-Za-z0-9_])(?:(?:un)?registerForRemoteNotifications|requestAuthorization|setNotificationCategories|UIApplicationDelegate|SnowlightPhone)(?![A-Za-z0-9_])/, null, null],
  [STORM_CARDS, /(?<![A-Za-z0-9_])(?:ActivityKit|Activity\s*<|Activity\s*\.\s*request|ActivityAuthorizationInfo|ActivityAttributes|ActivityUIDismissalPolicy|ActivityConfiguration|pushToStartToken[A-Za-z]*)/, 'ActivityKit', 'let cards = Activity<StormMorning>.activities', STORM_OTHERS],
];

/**
 * (k) The form of the app that gets alerts (rule alerts.part): what it may ask Apple for, and project-alerts.yml, which adds
 * to project-widget.yml's app those rights and the storm card and no more. The app knows itself by the storm card's setting.
 */
const ALERTS_PROJECT = 'ios/project-alerts.yml';
const PUSH_RIGHTS = `${APP}Push.entitlements`;
const PUSH_RIGHTS_HOLDS = 'aps-environment $(SNOWLIGHT_PUSH) com.apple.developer.declared-age-range com.apple.developer.usernotifications.time-sensitive com.apple.security.application-groups group.$(SNOWLIGHT_APP_ID)';
const ALERTS_APP_LINES = [
  'include:', '  - project-widget.yml', 'name: SnowlightWithAlerts', 'targets:', '  Snowlight:',
  '    settings:', '      base:', '        CODE_SIGN_ENTITLEMENTS: App/Push.entitlements', '        INFOPLIST_KEY_NSSupportsLiveActivities: "YES"',
  '      configs:', '        Debug:', '          SNOWLIGHT_PUSH: development', '        Release:', '          SNOWLIGHT_PUSH: production',
];
const STORM_SETTING = 'NSSupportsLiveActivities';
const FORM_HAS_ALERTS = asWritten(`static let hasAlerts: Bool = Bundle.main.object(forInfoDictionaryKey: "${STORM_SETTING}") as? Bool == true`);
/**
 * (k) What keeps an app built without alerts silent (rule alerts.part): the places that ask `ThisApp.hasAlerts`, or what was
 * made of it, before a word on alerts or friends is shown, each held whole: [the file, the piece, what it is, a change that
 * breaks it]. The pictures and the UI tests run with the debug tour, which has an answer of its own to whether they are
 * there, so they cannot see the app's own answer go wrong.
 */
const ALERTS_SECTION = `${ALERTS_KIT}AlertsSection.swift`;
const ALERTS_OFFER = `${ALERTS_KIT}AlertsOffer.swift`;
const JOIN_PLACE = 'ios/SnowlightKit/Sources/SnowlightKit/Friends/JoinPlace.swift';
const OFF_TEXTS = [
  [ALERTS_DESK, "    static var isThere: Bool {\n        #if DEBUG\n        if TourPlan.ofThisLaunch != nil {\n            return TourAlerts.stage != nil\n        }\n        #endif\n        return ThisApp.hasAlerts\n    }\n", 'no switch for alerts in an app built without them', ["        #endif\n        return ThisApp.hasAlerts\n", "        #endif\n        return true\n"]],
  [ALERTS_DESK, "        let offers: Bool = AlertsDesk.isThere && stage != AlertsModel.Stage.on && !book.isPutOff && (stage != AlertsModel.Stage.young || hasAsked)\n        if offers != isOffered {\n            isOffered = offers\n        }\n", 'alerts offered on My School only where the switch is there', ['AlertsDesk.isThere && ', '']],
  [ALERTS_SECTION, "    var body: some View {\n        if AlertsDesk.isThere {\n", "Settings' section on alerts only where the switch is there", ['if AlertsDesk.isThere {', 'if true {']],
  [ALERTS_OFFER, "    var body: some View {\n        if desk.isOffered {\n", 'the button on My School only where alerts are offered', ['if desk.isOffered {', 'if true {']],
  [FRIENDS_STORE, "    static var isThere: Bool {\n        #if DEBUG\n        if TourPlan.ofThisLaunch != nil {\n            return true\n        }\n        #endif\n        return ThisApp.hasAlerts\n    }\n", 'no friends in an app built without alerts', ["        #endif\n        return ThisApp.hasAlerts\n", "        #endif\n        return true\n"]],
  [FRIENDS_STORE, "    func model(_ game: FriendsGame?, _ schools: ChosenSchools) -> FriendsModel? {\n        guard book.isIn || FriendsStore.isThere else {\n            return nil\n        }\n", 'no word of friends on Call it where they are not there', ['        guard book.isIn || FriendsStore.isThere else {\n            return nil\n        }\n', '']],
  [JOIN_PLACE, "                guard FriendsStore.isThere else {\n                    if link != nil {\n                        link = nil\n                        problem = FriendsProblem.notNow\n                    }\n                    return\n                }\n", "a friend's invitation answered with one line where friends are not there", ['guard FriendsStore.isThere else {', 'guard true else {']],
];
const OFF_FORMS = OFF_TEXTS.map(([path, text, what]) => [path, asWritten(text), what]);

/** Folders the build leaves behind, which are never committed (ios/.gitignore). */
const BUILD_FOLDERS = new Set(['Snowlight.xcodeproj', 'SnowlightWithWidget.xcodeproj', 'SnowlightWithAlerts.xcodeproj', 'out', '.build', 'DerivedData', '.swiftpm', 'node_modules']);

const RUNNERS = ['ubuntu-24.04', 'macos-26', 'xcode-27'];
const ACTIONS = ['actions/checkout@v7', 'actions/setup-node@v7', 'actions/upload-artifact@v7'];
/**
 * (a) Files that hold a key, a certificate, a profile, a signed app, or the owner's Apple ID:
 * Xcode's export of an account and its signing assets (.developerprofile), a request for a
 * certificate (.certSigningRequest, .csr: the email and the full name), a keychain.
 */
const SIGNING_ENDINGS = ['.p8', '.p12', '.cer', '.mobileprovision', '.provisionprofile', '.pem', '.ipa', '.developerprofile', '.certsigningrequest', '.csr', '.keychain', '.keychain-db'];
const LANGUAGE_ENDINGS = ['.strings', '.stringsdict', '.xcstrings'];
const TEXT_ENDINGS = ['.swift', '.mjs', '.js', '.sh', '.yml', '.yaml', '.txt', '.md', '.json', '.xcconfig', '.plist', '.gitignore', '.command', '.svg'];
const NAME_LITERAL = /^[a-z0-9.]+$/;

function isIosWorkflow(path) {
  return path.startsWith(`${WORKFLOWS}ios-`) && (path.endsWith('.yml') || path.endsWith('.yaml'));
}

/** A workflow of the site or the pipeline: read for one thing alone, the App Store's four secrets. */
function isOtherWorkflow(path) {
  return path.startsWith(WORKFLOWS) && /\.ya?ml$/.test(path) && !isIosWorkflow(path);
}

function isViewCode(path) {
  return path.endsWith('.swift') && (path.startsWith(KIT) || path.startsWith(APP) || path.startsWith(CARD) || path.startsWith(WIDGET_DIR)) && !path.includes('/Tour/');
}

/** The debug tour: the one part of the kit and the app that the words rules leave alone. */
function isTourCode(path) {
  return path.endsWith('.swift') && (path.startsWith(KIT) || path.startsWith(APP)) && path.includes('/Tour/');
}

/**
 * (e) The first line of code in a tour file that a release build would hold, or null when
 * there is none. Every line of code must sit inside one `#if DEBUG` block that stands at
 * the top of the file's nesting and has no `#else` or `#elseif` of its own. An import
 * counts as code: a release build must not even link what the tour uses.
 * @param {string} code Swift source with comments and the contents of strings blanked.
 * @returns {{ line: number, what: string } | null}
 */
function outsideDebug(code) {
  const lines = code.split('\n');
  let depth = 0;
  let inDebug = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    const number = index + 1;
    if (line === '') continue;
    if (/^#if(?![A-Za-z0-9_])/.test(line)) {
      if (depth === 0) {
        if (!/^#if\s+DEBUG$/.test(line)) return { line: number, what: `'${line}' is not '#if DEBUG'` };
        inDebug = true;
      }
      depth += 1;
      continue;
    }
    if (/^#endif(?![A-Za-z0-9_])/.test(line)) {
      if (depth === 0) return { line: number, what: "an '#endif' that closes nothing" };
      depth -= 1;
      if (depth === 0) inDebug = false;
      continue;
    }
    if (/^#else(?:if)?(?![A-Za-z0-9_])/.test(line)) {
      if (depth <= 1) return { line: number, what: `'${line}' gives the debug block a branch that a release build would hold` };
      continue;
    }
    if (!inDebug) return { line: number, what: 'code outside #if DEBUG' };
  }
  if (depth !== 0) return { line: lines.length, what: "an '#if' that is never closed" };
  return null;
}

// Reading Swift ----------------------------------------------------------------------------

/**
 * Splits Swift source into what is code and what is not.
 *
 * `code` is the source with every comment blanked and the contents of every string
 * literal blanked (the quotes stay), so a rule that looks for a name never finds it in a
 * comment or inside a string. Code inside a string's interpolation stays code.
 * `uncommented` is the source with only the comments blanked.
 * `literals` lists every string literal: its line, its text, and whether it interpolates.
 * Both texts keep every line break, so a position gives the same line in all three.
 * @param {string} text
 */
function readSwift(text) {
  const code = text.split('');
  const uncommented = text.split('');
  /** @type {Array<{ line: number, value: string, interpolated: boolean }>} */
  const literals = [];
  const size = text.length;
  let at = 0;
  let line = 1;

  const blank = (target, index) => {
    if (target[index] !== '\n') target[index] = ' ';
  };
  const step = () => {
    if (text[at] === '\n') line += 1;
    at += 1;
  };

  /** Skips a comment that starts at `at`; true if there was one. */
  function comment() {
    if (text[at] === '/' && text[at + 1] === '/') {
      while (at < size && text[at] !== '\n') {
        blank(code, at);
        blank(uncommented, at);
        at += 1;
      }
      return true;
    }
    if (text[at] === '/' && text[at + 1] === '*') {
      let depth = 0;
      while (at < size) {
        if (text[at] === '/' && text[at + 1] === '*') {
          depth += 1;
          blank(code, at);
          blank(uncommented, at);
          blank(code, at + 1);
          blank(uncommented, at + 1);
          at += 2;
          continue;
        }
        if (text[at] === '*' && text[at + 1] === '/') {
          depth -= 1;
          blank(code, at);
          blank(uncommented, at);
          blank(code, at + 1);
          blank(uncommented, at + 1);
          at += 2;
          if (depth === 0) break;
          continue;
        }
        blank(code, at);
        blank(uncommented, at);
        step();
      }
      return true;
    }
    return false;
  }

  /** How a string starts at `at`, or null: the number of # before it and of quotes. */
  function stringStart() {
    let pounds = 0;
    while (text[at + pounds] === '#') pounds += 1;
    if (text[at + pounds] !== '"') return null;
    const triple = text[at + pounds + 1] === '"' && text[at + pounds + 2] === '"';
    return { pounds, quotes: triple ? 3 : 1 };
  }

  /** Reads one string literal that starts at `at`. */
  function string(start) {
    const literal = { line, value: '', interpolated: false };
    literals.push(literal);
    at += start.pounds + start.quotes;
    const closes = () => {
      for (let k = 0; k < start.quotes; k += 1) if (text[at + k] !== '"') return false;
      for (let k = 0; k < start.pounds; k += 1) if (text[at + start.quotes + k] !== '#') return false;
      return true;
    };
    while (at < size) {
      if (closes()) {
        at += start.quotes + start.pounds;
        return;
      }
      if (text[at] === '\\') {
        let k = 1;
        while (k <= start.pounds && text[at + k] === '#') k += 1;
        if (k === start.pounds + 1) {
          // An escape. An opening parenthesis after it starts an interpolation: code.
          if (text[at + k] === '(') {
            literal.interpolated = true;
            for (let j = 0; j <= k; j += 1) blank(code, at + j);
            at += k + 1;
            codeUntilClose();
            continue;
          }
          for (let j = 0; j <= k; j += 1) {
            literal.value += text[at + j] ?? '';
            blank(code, at + j);
          }
          at += k;
          step();
          continue;
        }
      }
      if (text[at] === '\n' && start.quotes === 1) return; // an unfinished string ends with its line
      literal.value += text[at];
      blank(code, at);
      step();
    }
  }

  /** Reads code inside an interpolation, up to and past its closing parenthesis. */
  function codeUntilClose() {
    let depth = 1;
    while (at < size) {
      if (comment()) continue;
      const start = stringStart();
      if (start !== null) {
        string(start);
        continue;
      }
      if (text[at] === '(') depth += 1;
      if (text[at] === ')') {
        depth -= 1;
        if (depth === 0) {
          blank(code, at);
          at += 1;
          return;
        }
      }
      step();
    }
  }

  while (at < size) {
    if (comment()) continue;
    const start = stringStart();
    if (start !== null) {
      string(start);
      continue;
    }
    step();
  }
  return { code: code.join(''), uncommented: uncommented.join(''), literals };
}

/** The line of a position in a text. */
function lineAt(text, index) {
  let line = 1;
  for (let k = 0; k < index; k += 1) if (text[k] === '\n') line += 1;
  return line;
}

/** Every match of a pattern in a text, with its line. */
function matches(text, pattern) {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  const found = [];
  for (const match of text.matchAll(new RegExp(pattern.source, flags))) {
    found.push({ line: lineAt(text, match.index), text: match[0], match });
  }
  return found;
}

/**
 * A text file's values without its comments: a `#` or a `//` that starts a line or
 * follows a space starts a comment, to the end of the line. Swift is read properly.
 */
function withoutComments(path, text) {
  if (path.endsWith('.swift')) return readSwift(text).uncommented;
  const hash = /\.(ya?ml|sh|txt|command|gitignore)$/.test(path);
  const slashes = /\.(mjs|js|xcconfig)$/.test(path);
  return text
    .split('\n')
    .map((line) => {
      let kept = line;
      if (hash) kept = kept.replace(/(^|\s)#.*$/, '$1');
      if (slashes) kept = kept.replace(/(^|\s)\/\/.*$/, '$1');
      return kept;
    })
    .join('\n');
}

// The rules ------------------------------------------------------------------------------

/** Names a view may not use, each with what it is. (b) */
const VIEW_SYSTEM_WORDS = [
  [/\.formatted\s*\(/, 'a system formatter (.formatted)'],
  [/(?<![A-Za-z0-9_])[A-Za-z0-9_]*Formatter(?![A-Za-z0-9_])/, 'a system formatter'],
  [/(?<![A-Za-z0-9_])[A-Za-z0-9_]*FormatStyle(?![A-Za-z0-9_])/, 'a system format style'],
  [/(?<![A-Za-z0-9_])String\s*(?:\(|\.init(?![A-Za-z0-9_]))/, 'String( turns a value into words'],
  [/(?<![A-Za-z0-9_])LocalizedStringKey(?![A-Za-z0-9_])/, 'a localized string'],
  [/(?<![A-Za-z0-9_])LocalizedStringResource(?![A-Za-z0-9_])/, 'a localized string'],
  [/(?<![A-Za-z0-9_])NSLocalizedString(?![A-Za-z0-9_])/, 'a localized string'],
  [/(?<![A-Za-z0-9_])AttributedString\s*\(/, 'an attributed string'],
  [/(?<![A-Za-z0-9_])DatePicker(?![A-Za-z0-9_])/, 'a control iOS words for us'],
];

/**
 * Other ways for a view to come by text that its screen model did not hand it: a value's
 * own description, the text forms SnowlightCore keeps to itself, a binding's raw value,
 * reflection, the compiler's own literals, a cast to text. (b)
 */
const VIEW_VALUE_WORDS = [
  [/\.\s*description(?![A-Za-z0-9_])/, '.description'],
  [/\.\s*debugDescription(?![A-Za-z0-9_])/, '.debugDescription'],
  [/\.\s*localizedDescription(?![A-Za-z0-9_])/, '.localizedDescription'],
  [/\.\s*rawValue(?![A-Za-z0-9_])/, '.rawValue'],
  [/\.\s*stored(?![A-Za-z0-9_])/, "a choice's stored form"],
  [/\.\s*hex(?![A-Za-z0-9_])/, "a color's text form"],
  [/\.\s*wrappedValue(?![A-Za-z0-9_])/, "a binding's raw value"],
  [/(?<![A-Za-z0-9_])Mirror(?![A-Za-z0-9_])/, 'reflection, which hands out the names of fields'],
  [/#(?:function|fileID|filePath|file|dsohandle)(?![A-Za-z0-9_])/, "a literal the compiler fills with a name"],
  [/(?<![A-Za-z0-9_])as\s*[?!]?\s*(?:String|Substring|Character|NSString|StaticString)(?![A-Za-z0-9_])/, 'a cast to text'],
  [/(?<![A-Za-z0-9_)\]>?!])\.\s*init(?![A-Za-z0-9_])/, 'an initializer whose type is left to the compiler (name the type: in a view it could be text)'],
  [/(?<![A-Za-z0-9_])(?:Character|UnicodeScalar|Unicode\s*\.\s*Scalar)(?![A-Za-z0-9_])/, 'a character made from a number'],
];

/** What was typed into search may reach a view only as its binding, `$query.typed`. (b) */
const TYPED = /\.\s*typed(?![A-Za-z0-9_])/;
const BINDING_BEFORE = /\$[A-Za-z_][A-Za-z0-9_]*\s*$/;

const WORD_TABLES = /(?<![A-Za-z0-9_])(SiteWords|SiteFormat|AppWords|DetailsWords|SeasonWords)(?![A-Za-z0-9_])/;
const TEXT_MAKER = /(?<![A-Za-z0-9_])Text\s*(?:\(|\.\s*init(?![A-Za-z0-9_]))/;
const TEXT_VERBATIM = /^Text\(\s*verbatim\s*:/;
const DRAWN = /(?<![A-Za-z0-9_])drawnString(?![A-Za-z0-9_])/;

/**
 * Every way SnowlightCore outside Words/ could make a ShownText: by its name, by an
 * initializer whose type is left to the compiler, through another name for the type, the
 * type passed around as a value, or an extension of the type. (b)
 */
const SHOWN_MAKERS = [
  [/(?<![A-Za-z0-9_])ShownText\s*(?:\(|\.\s*init(?![A-Za-z0-9_]))/, 'ShownText( outside Words/'],
  [/(?<![A-Za-z0-9_)\]>?!])\.\s*init(?![A-Za-z0-9_])/, 'an initializer whose type is left to the compiler (name the type; outside Words/ it could be a ShownText)'],
  [/(?<![A-Za-z0-9_])ShownText\s*\.\s*self(?![A-Za-z0-9_])/, 'the ShownText type passed around as a value'],
  [/(?<![A-Za-z0-9_])typealias\s[^\n=]*=\s*(?:SnowlightCore\s*\.\s*)?ShownText(?![A-Za-z0-9_])/, 'another name for ShownText'],
  [/(?<![A-Za-z0-9_])extension\s+(?:SnowlightCore\s*\.\s*)?ShownText(?![A-Za-z0-9_])/, 'an extension of ShownText outside Words/'],
];

/**
 * The device's clock, zone and languages. Each entry is a pattern, what it is, and an
 * example: the self-test plants every example in SnowlightCore, in a test and in a view,
 * and each must be refused in all three. (c)
 */
const CLOCK_ZONE = [
  [/(?<![A-Za-z0-9_])Date\s*\(\s*\)/, 'Date()', 'let now = Date()'],
  [/(?<![A-Za-z0-9_])Date\s*\.\s*init\s*\(\s*\)/, 'Date.init()', 'let now = Date.init()'],
  [/(?<![A-Za-z0-9_)\]>?!])\.\s*init\s*\(\s*\)/, 'an empty .init() whose type is left to the compiler (a Date made so reads the clock)', 'let now: Date = .init()'],
  [/(?<![A-Za-z0-9_])Date\s*\.\s*now(?![A-Za-z0-9_])/, 'Date.now', 'let now = Date.now'],
  [/(?<![A-Za-z0-9_])\.\s*now(?![A-Za-z0-9_])/, 'a .now with no named value before it', 'let now: Date = .now'],
  [/(?<![A-Za-z0-9_])timeIntervalSinceNow(?![A-Za-z0-9_])/, 'timeIntervalSinceNow', 'let age = posted.timeIntervalSinceNow'],
  [/(?<![A-Za-z0-9_])(?:NSDate|Date)\s*\.\s*timeIntervalSinceReferenceDate(?![A-Za-z0-9_])/, 'the clock as seconds since 2001', 'let seconds = Date.timeIntervalSinceReferenceDate'],
  [/\.\s*current(?![A-Za-z0-9_])/, '.current', 'let zone = TimeZone.current'],
  [/(?<![A-Za-z0-9_])(?:let|var|func|case)\s+current(?![A-Za-z0-9_])/, 'something of our own named current', 'let current = 3'],
  [/(?<![A-Za-z0-9_])autoupdatingCurrent(?![A-Za-z0-9_])/, 'autoupdatingCurrent', 'let zone = TimeZone.autoupdatingCurrent'],
  [/(?<![A-Za-z0-9_])ProcessInfo(?![A-Za-z0-9_])/, 'ProcessInfo', 'let up = ProcessInfo.processInfo.systemUptime'],
  [/(?<![A-Za-z0-9_])Calendar(?![A-Za-z0-9_])/, 'Calendar', 'let calendar = Calendar(identifier: .gregorian)'],
  [/(?<![A-Za-z0-9_])NSDate(?![A-Za-z0-9_])/, 'NSDate', 'let now = NSDate()'],
  [/(?<![A-Za-z0-9_])NSTimeZone(?![A-Za-z0-9_])/, 'NSTimeZone', 'let zone = NSTimeZone.local'],
  [/(?<![A-Za-z0-9_])NSCalendar(?![A-Za-z0-9_])/, 'NSCalendar', 'let calendar = NSCalendar(identifier: .gregorian)'],
  [/(?<![A-Za-z0-9_])NSLocale(?![A-Za-z0-9_])/, 'NSLocale', 'let locale = NSLocale(localeIdentifier: name)'],
  [/(?<![A-Za-z0-9_])preferredLanguages(?![A-Za-z0-9_])/, "the phone's languages", 'let languages = Locale.preferredLanguages'],
  [/(?<![A-Za-z0-9_])CFAbsoluteTimeGetCurrent(?![A-Za-z0-9_])/, 'CFAbsoluteTimeGetCurrent', 'let now = CFAbsoluteTimeGetCurrent()'],
  [/(?<![A-Za-z0-9_])CF(?:TimeZone|Calendar|Locale)[A-Za-z0-9_]*/, 'a Core Foundation zone, calendar or locale', 'let zone = CFTimeZoneCopyDefault()'],
  [/(?<![A-Za-z0-9_])Dispatch(?:Wall)?Time\s*\.\s*now(?![A-Za-z0-9_])/, 'DispatchTime.now', 'let at = DispatchTime.now()'],
  [/(?<![A-Za-z0-9_])(?:ContinuousClock|SuspendingClock)(?![A-Za-z0-9_])/, 'a system clock', 'let clock = ContinuousClock()'],
  [/(?<![A-Za-z0-9_])(?:clock_gettime(?:_nsec_np)?|gettimeofday|mach_absolute_time|mach_continuous_time)(?![A-Za-z0-9_])/, "the C library's clock", 'let status = clock_gettime(CLOCK_REALTIME, &spec)'],
  [/(?<![A-Za-z0-9_.])time\s*\(\s*(?:nil|&)/, "the C library's time()", 'let seconds = time(nil)'],
  [/(?<![A-Za-z0-9_])(?:localtime(?:_r)?|gmtime(?:_r)?|mktime|timegm|strftime|tzset|tzname)(?![A-Za-z0-9_])/, "the C library's zone", 'let parts = localtime_r(&seconds, &broken)'],
  [/(?<![A-Za-z0-9_])typealias\s+[A-Za-z_][A-Za-z0-9_]*\s*=\s*(?:Foundation\s*\.\s*)?(?:Date|TimeZone|Locale|DispatchTime)(?![A-Za-z0-9_])/, 'another name for a clock or zone type', 'typealias Moment = Date'],
  [/(?<![A-Za-z0-9_])(?:Date|TimeZone|Locale)\s*\.\s*self(?![A-Za-z0-9_])/, 'a clock or zone type passed around as a value', 'let kind = Date.self'],
];

/**
 * The process's environment, and the phone's own settings store: SnowlightCore is handed
 * a store (AppearanceChoice.kept(in:)) and never takes the phone's. In SnowlightCore and
 * the tests. (c)
 */
const ENVIRONMENT = [
  [/(?<![A-Za-z0-9_])(?:getenv|secure_getenv|setenv|unsetenv|putenv|environ)(?![A-Za-z0-9_])/, "the process's environment", 'let zone = getenv("TZ")'],
  [/(?<![A-Za-z0-9_])environment(?![A-Za-z0-9_])/, "the process's environment", 'let all = info.environment'],
  [/(?<![A-Za-z0-9_])UserDefaults\s*(?:\.\s*standard|\(\s*\))/, "the phone's own settings store", 'let store = UserDefaults.standard'],
  [/(?<![A-Za-z0-9_])\.\s*standard(?![A-Za-z0-9_])/, 'a .standard with no named type before it (the phone\'s own settings store, say)', 'let store: UserDefaults = .standard'],
];

/** The network. Nothing in M0 reads it: not SnowlightCore, not a test, not a view. (c) */
const NETWORK = [
  [/(?<![A-Za-z0-9_])(?:NS)?URLSession[A-Za-z0-9_]*/, 'URLSession', 'URLSession.shared.dataTask(with: request).resume()'],
  [/(?<![A-Za-z0-9_])(?:NS)?(?:Mutable)?URLRequest(?![A-Za-z0-9_])/, 'URLRequest', 'let request = URLRequest(url: address)'],
  [/(?<![A-Za-z0-9_])NSURLConnection(?![A-Za-z0-9_])/, 'NSURLConnection', 'NSURLConnection.sendAsynchronousRequest(request, queue: queue) { _, _, _ in }'],
  [/(?<![A-Za-z0-9_])URL\s*\(\s*string\s*:/, 'a URL made from text', 'let address = URL(string: text)'],
  [/(?<![A-Za-z0-9_])URLComponents(?![A-Za-z0-9_])/, 'URLComponents', 'let parts = URLComponents(string: text)'],
  [/(?<![A-Za-z0-9_])NW(?:Connection|Listener|PathMonitor|Endpoint|Browser)(?![A-Za-z0-9_])/, "Apple's Network framework", 'let link = NWConnection(host: host, port: 443, using: .tls)'],
  [/(?<![A-Za-z0-9_])CF(?:Stream|Socket|Network|Host|HTTP)[A-Za-z0-9_]*/, 'a Core Foundation socket or stream', 'CFStreamCreatePairWithSocketToHost(nil, host, 443, &input, &output)'],
  [/(?<![A-Za-z0-9_])getStreamsToHost(?![A-Za-z0-9_])/, 'a stream to a host', 'Stream.getStreamsToHost(withName: host, port: 443, inputStream: &input, outputStream: &output)'],
];
/** A string literal that names a place on a network. */
const ADDRESS_LITERAL = /[A-Za-z][A-Za-z0-9+.-]*:\/\//;

/**
 * What else of the device a view could read and turn into words: its zone and language,
 * the app's bundle, the phone's name, the clipboard, the file system, the settings store.
 * Only Shell/WindowStyle.swift and Shell/SchoolStore.swift may hold the settings store, and they
 * read the appearance and the picked schools through SnowlightCore. (b)
 */
const VIEW_DEVICE = [
  [/(?<![A-Za-z0-9_])TimeZone(?![A-Za-z0-9_])/, 'TimeZone', 'let zone = TimeZone(identifier: name)'],
  [/(?<![A-Za-z0-9_])Locale(?![A-Za-z0-9_])/, 'Locale', 'let locale = Locale(identifier: name)'],
  [/(?<![A-Za-z0-9_])Bundle(?![A-Za-z0-9_])/, "the app's bundle", 'let id = Bundle.main.bundleIdentifier'],
  [/(?<![A-Za-z0-9_])UIDevice(?![A-Za-z0-9_])/, 'UIDevice', 'let phone = UIDevice.current.name'],
  [/(?<![A-Za-z0-9_])UIApplication(?![A-Za-z0-9_])/, 'UIApplication', 'let icon = UIApplication.shared.alternateIconName'],
  [/(?<![A-Za-z0-9_])UIPasteboard(?![A-Za-z0-9_])/, 'the clipboard', 'let pasted = UIPasteboard.general.string'],
  [/(?<![A-Za-z0-9_])FileManager(?![A-Za-z0-9_])/, 'the file system', 'let folder = FileManager.default.temporaryDirectory'],
  [/(?<![A-Za-z0-9_])NS(?:HomeDirectory|TemporaryDirectory|UserName|FullUserName|OpenStepRootDirectory|StringFrom[A-Za-z]+)(?![A-Za-z0-9_])/, 'a name the system hands out as text', 'let home = NSHomeDirectory()'],
  [/(?<![A-Za-z0-9_])URL(?![A-Za-z0-9_])/, 'a URL, whose parts are text', 'let folder = URL.documentsDirectory'],
  [/(?<![A-Za-z0-9_])UserDefaults(?![A-Za-z0-9_])/, 'the settings store (only Shell/WindowStyle.swift and Shell/SchoolStore.swift hold it)', 'let store = UserDefaults.standard'],
  [/(?<![A-Za-z0-9_])(?:string|stringArray|object|array|dictionary|value|url)\s*\(\s*forKey\s*:/, 'a stored value read as it is', 'let kept = store.string(forKey: key)'],
  [/(?<![A-Za-z0-9_])dictionaryRepresentation(?![A-Za-z0-9_])/, 'every stored value at once', 'let all = store.dictionaryRepresentation()'],
  [/(?<![A-Za-z0-9_])UUID(?![A-Za-z0-9_])/, 'a random identifier, whose text form is a word', 'Button(UUID().uuidString) { }'],
  [/(?<![A-Za-z0-9_])CommandLine(?![A-Za-z0-9_])/, "the app's launch arguments, which are text", 'Button(CommandLine.arguments[0]) { }'],
  [/(?<![A-Za-z0-9_])(?:fontName|familyName|familyNames|fontNames|accessibilityName|persistentIdentifier|accessibilityIdentifier|_kvcKeyPathString)(?![A-Za-z0-9_])/, 'a name the system hands out as text', 'Button(UIFont.systemFont(ofSize: 1).fontName) { }'],
];
const SETTINGS_STORE = 'the settings store (only Shell/WindowStyle.swift and Shell/SchoolStore.swift hold it)';
/** The two of VIEW_DEVICE that Map/MapResources.swift may name (rule map.resources). */
const BUNDLE_NAME = "the app's bundle";
const URL_NAME = 'a URL, whose parts are text';
/** The one of VIEW_SYSTEM_WORDS that Map/MapResources.swift may use in one form (rule map.resources). */
const STRING_MAKER = 'String( turns a value into words';

/**
 * What a view may not lay itself out by: the device's screen, its idiom, its orientation.
 * A screen is laid out from the room its window gives it and the system's width class
 * (SnowlightCore's ContentLayout), because the same app runs on an iPhone 17 Pro, on the
 * iPhone Duo closed and open, and a fold changes the room while it runs. UIDevice is
 * already refused by the list above. (b)
 */
const VIEW_LAYOUT = [
  [/(?<![A-Za-z0-9_])UIScreen(?![A-Za-z0-9_])/, "the device's screen", 'let wide = UIScreen.main.bounds.width'],
  [/(?<![A-Za-z0-9_])(?:UIUserInterfaceIdiom|userInterfaceIdiom)(?![A-Za-z0-9_])/, "the device's idiom", 'let pad = traits.userInterfaceIdiom == .pad'],
  [/(?<![A-Za-z0-9_])(?:UIInterfaceOrientation|UIDeviceOrientation|interfaceOrientation|isPortrait|isLandscape)(?![A-Za-z0-9_])/, 'the orientation (the inner screen of the Duo does not follow it; lay out by the width class)', 'let side = scene.interfaceOrientation.isLandscape'],
  [/(?<![A-Za-z0-9_])(?:nativeBounds|nativeScale)(?![A-Za-z0-9_])/, "the screen's own measure", 'let pixels = window.windowScene?.screen.nativeBounds'],
];
/** A number in a view's code: a length of 300 points or more is the size of a screen. (b) */
const VIEW_NUMBER = /(?<![A-Za-z0-9_.])[0-9][0-9_]*(?:\.[0-9]+)?(?![A-Za-z0-9_.])/;
const SCREEN_SIZED = 300;

/**
 * Ways around the type system, which would let code make a ShownText it may not make, or
 * read text a type keeps to itself: a cast the compiler does not check, raw memory, a
 * symbol looked up by its name. In the views and in SnowlightCore. (b)
 */
const UNSAFE = [
  [/(?<![A-Za-z0-9_])(?:unsafeBitCast|unsafeDowncast)(?![A-Za-z0-9_])/, 'a cast the compiler does not check', 'let made = unsafeBitCast(characters, to: Said.self)'],
  [/(?<![A-Za-z0-9_])(?:Unsafe[A-Za-z0-9_]*|withUnsafe[A-Za-z0-9_]*|Unmanaged|withMemoryRebound|assumingMemoryBound|bindMemory)(?![A-Za-z0-9_])/, 'raw memory', 'let bytes = withUnsafeBytes(of: value) { Array($0) }'],
  [/(?<![A-Za-z0-9_])(?:dlsym|dlopen|NSClassFromString|NSSelectorFromString|NSProtocolFromString)(?![A-Za-z0-9_])|@_silgen_name|@_cdecl/, 'a symbol looked up by its name', 'let call = dlsym(nil, name)'],
];
const RAW_MEMORY = 'raw memory';

/**
 * Imports that see past what SnowlightCore makes public: a testable import hands the kit
 * every internal name (ShownText's initializer, the stored forms), and the underscored
 * attributes (@_spi, @_private and the like) do the same. Anywhere in the kit and the
 * app, the tour included. (b)
 */
const PRIVATE_IMPORT = /(?<![A-Za-z0-9_])@(?:testable|_[A-Za-z0-9_]+)(?![A-Za-z0-9_])/;

/**
 * What else of the machine SnowlightCore could read: its files, the app's bundle, a
 * process or its arguments, a random value, the user's own folders. SnowlightCore is
 * handed its data and gives the same answer every time. (c)
 */
const CORE_HOST = [
  [/(?<![A-Za-z0-9_])(?:FileManager|FileHandle|InputStream|OutputStream|fopen|opendir)(?![A-Za-z0-9_])/, "the machine's files", 'let kept = FileManager.default.contents(atPath: path)'],
  [/(?<![A-Za-z0-9_])(?:Data|NSData|String|NSString)\s*\(\s*contentsOf(?:File)?\s*:/, 'a file read by its address', 'let kept = try? Data(contentsOf: address)'],
  [/(?<![A-Za-z0-9_])Bundle(?![A-Za-z0-9_])/, "the app's bundle", 'let id = Bundle.main.bundleIdentifier'],
  [/(?<![A-Za-z0-9_])(?:CommandLine|Process|NSTask|posix_spawn[A-Za-z_]*|popen)(?![A-Za-z0-9_])/, 'a process or its arguments', 'let said = CommandLine.arguments'],
  [/(?<![A-Za-z0-9_])(?:random|randomElement|shuffled|shuffle|arc4random[A-Za-z0-9_]*|SystemRandomNumberGenerator|UUID|drand48)(?![A-Za-z0-9_])/, 'a random value (the core gives the same answer every time)', 'let pick = Int.random(in: 0...9)'],
  [/(?<![A-Za-z0-9_])(?:homeDirectory[A-Za-z]*|temporaryDirectory|currentDirectoryPath|NSHomeDirectory[A-Za-z]*|NSTemporaryDirectory|NSUserName|NSFullUserName)(?![A-Za-z0-9_])/, "this machine's own folders or user", 'let folder = NSTemporaryDirectory()'],
];
/** A child process Swift Testing starts (an exit test): in JUDGE_STOPS alone. (c) */
const CHILD_PROCESS = [/(?<![A-Za-z0-9_])(?:processExitsWith|ExitTest)(?![A-Za-z0-9_])/, 'a child process (an exit test)', 'await #expect(processExitsWith: .success) { }'];
/** The tests read their fixtures from their own bundle, and nothing else of the machine. (c) */
const TEST_HOST = [CORE_HOST[3], CORE_HOST[5], CHILD_PROCESS];
/** A string literal that is a path on this machine. In SnowlightCore and the tests. (c) */
const MACHINE_PATH_LITERAL = /^\/[A-Za-z]/;

/**
 * The types that hold text. SnowlightCore's public surface may name one of them in two
 * places only: the characters of a ShownText, which Shell/Shown.swift alone reads, and what
 * a person typed into search, which goes back to the system's own field. (b)
 */
const STRING_TYPE = /(?<![A-Za-z0-9_])(?:String|Substring|Character|StringProtocol|StaticString|NSString|NSMutableString|NSAttributedString|AttributedString|AttributedSubstring|LocalizedStringKey|LocalizedStringResource|UnicodeScalar|Unicode\s*\.\s*Scalar)(?![A-Za-z0-9_])/;
const PUBLIC_TEXT = new Set([
  'ios/SnowlightCore/Sources/SnowlightCore/Words/ShownText.swift drawnString',
  'ios/SnowlightCore/Sources/SnowlightCore/Screens/ShellModel.swift typed',
]);

/** A formatter. (c) */
const CORE_FORMATTER = [
  [/(?<![A-Za-z0-9_])[A-Za-z0-9_]*Formatter(?![A-Za-z0-9_])/, 'a formatter'],
  [/(?<![A-Za-z0-9_])[A-Za-z0-9_]*FormatStyle(?![A-Za-z0-9_])/, 'a format style'],
  [/\.formatted\s*\(/, '.formatted('],
];

/** A pattern engine, or a character test that reaches beyond ASCII. (c) */
const CORE_PATTERN = [
  'NSRegularExpression',
  'Regex',
  'regularExpression',
  'wholeMatch',
  'firstMatch',
  'prefixMatch',
  'CharacterSet',
  'whitespacesAndNewlines',
  'trimmingCharacters',
  'isWhitespace',
  'isNumber',
  'isLetter',
  'wholeNumberValue',
].map((name) => [new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`), name]);
CORE_PATTERN.push([/\.\s*whitespaces(?![A-Za-z0-9_])/, '.whitespaces']);

/** A crash path. (c) */
const CORE_CRASH = [
  [/(?<![A-Za-z0-9_])try!/, 'try!'],
  [/(?<![A-Za-z0-9_])as!/, 'as!'],
  [/(?<![A-Za-z0-9_])fatalError\s*\(/, 'fatalError('],
  [/(?<![A-Za-z0-9_])preconditionFailure\s*\(/, 'preconditionFailure('],
  [/(?<![A-Za-z0-9_])assertionFailure\s*\(/, 'assertionFailure('],
  // A value followed at once by `!`: a forced unwrap, or a type that unwraps itself.
  [/[A-Za-z0-9_)\]?>]!(?!=)/, 'a forced unwrap'],
];

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const EM_DASH = /[\u2014\u2015\u2E3A\u2E3B]|--/u;
const EXCLAMATION = /[!\u00A1\u203C\u2049]/u;

/** What a flat glyph never holds (M1 2.9): each would draw it other than as one filled shape. (f) */
const GLYPH_NEVER = ['<mask', 'var(', 'currentColor', 'stroke', 'transform', 'style=', 'opacity'];

/**
 * (f) A glyph is flat: one `<path`, one `fill=` and it is `fill="#000"`, and none of
 * GLYPH_NEVER. An .svg that was not read as text is itself a hit.
 * @param {string} path
 * @param {string | null} text
 * @param {(rule: string, path: string, line: number, what: string) => void} hit
 */
function checkGlyph(path, text, hit) {
  if (text === null) {
    hit('glyph.flat', path, 0, 'an .svg that was not read as text');
    return;
  }
  const lineOf = (index) => text.slice(0, index).split('\n').length;
  const all = (needle) => {
    const found = [];
    for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + 1)) found.push(at);
    return found;
  };
  const paths = all('<path');
  if (paths.length !== 1) hit('glyph.flat', path, lineOf(paths[1] ?? 0), `${paths.length} <path elements, not one`);
  const fills = all('fill=');
  if (fills.length !== 1) hit('glyph.flat', path, lineOf(fills[1] ?? 0), `${fills.length} fill= attributes, not one`);
  for (const at of fills) {
    if (!text.startsWith('fill="#000"', at)) hit('glyph.flat', path, lineOf(at), `a fill that is not fill="#000": ${text.slice(at, at + 24)}`);
  }
  for (const never of GLYPH_NEVER) {
    const found = all(never);
    if (found.length > 0) hit('glyph.flat', path, lineOf(found[0]), `${never} in a glyph`);
  }
}

/**
 * Checks a tree of files. `files` maps a repository path to the file's text; a file
 * that is not text maps to null. `banned` is the site's list of banned words.
 * @param {Map<string, string | null>} files
 * @param {ReadonlyArray<readonly [string, string]>} banned
 * @returns {Array<{ rule: string, path: string, line: number, what: string }>}
 */
function checkTree(files, banned) {
  /** @type {Array<{ rule: string, path: string, line: number, what: string }>} */
  const hits = [];
  const hit = (rule, path, line, what) => hits.push({ rule, path, line, what });
  const mapAllowed = mapNamesAllowed(files);

  for (const [path, text] of files) {
    const underIos = path.startsWith('ios/');
    const workflow = isIosWorkflow(path);
    if (isOtherWorkflow(path) && text !== null) checkStoreSecretsElsewhere(path, text, hit);
    if (!underIos && !workflow) continue;

    // (a) Signing files, and the one config file that lives only on the borrowed Mac.
    if (SIGNING_ENDINGS.some((ending) => path.toLowerCase().endsWith(ending))) {
      hit('signing.file', path, 0, 'a certificate, key or profile file');
    }
    if (underIos && (path.split('/').pop() ?? '').startsWith('Local.xcconfig')) {
      hit('signing.file', path, 0, 'Local.xcconfig, or a copy of it, is never committed: it holds the owner\'s team');
    }
    if (path.split('/').slice(0, -1).some((part) => part.endsWith('.xcarchive'))) {
      hit('signing.file', path, 0, 'an archive of a signed build');
    }
    // (a) The values that are never committed, in the whole text of every file.
    if (text !== null) checkPrivate(path, text, hit);

    // (b) The app is English only: no language files.
    if (underIos && path.split('/').some((part) => part.endsWith('.lproj'))) {
      hit('language.file', path, 0, 'a .lproj folder');
    }
    if (underIos && LANGUAGE_ENDINGS.some((ending) => path.endsWith(ending))) {
      hit('language.file', path, 0, 'a strings file');
    }

    // (f) Our own glyphs are flat.
    if (underIos && path.endsWith('.svg')) checkGlyph(path, text, hit);

    if (text === null || path === SELF || path === README) continue;
    const values = withoutComments(path, text);

    // (a) Signing settings and secrets, in every text file.
    for (const found of matches(values, PROFILE_NAMES)) {
      if (PHONES_KEY_FILES.has(path) && PHONES_KEY_FILES.get(path).test(values.split('\n')[found.line - 1])) continue;
      hit('signing.profile', path, found.line, `${found.text}: a provisioning profile, or a setting or key that names one`);
    }
    for (const found of matches(values, /CODE_SIGN_IDENTITY(?:\[[^\]\n]*\])?[ \t]*[=:][ \t]*([^\n]*)/)) {
      const value = found.match[1].trim().replace(/[\\,;]+$/, '').trim().replace(/^(["'])(.*)\1$/, '$2');
      const first = value.split(/\s+/)[0].replace(/^(["'])(.*)\1$/, '$2');
      if (first !== '-') hit('signing.identity', path, found.line, `CODE_SIGN_IDENTITY is given '${value}', not '-'`);
    }
    // (a) A signed build is made only by tools/phone.sh, on the owner's Mac, and by tools/store.sh, for
    // the App Store, which registers no phone: no other file asks Xcode to make a profile, and no file
    // allows signing.
    if (path !== PHONE_SCRIPT_PATH) {
      for (const found of matches(values, PROVISIONING_FLAGS)) {
        if (path === STORE_SCRIPT_PATH && found.text === '-allowProvisioningUpdates') continue;
        hit('signing.build', path, found.line, `${found.text}: only tools/phone.sh, on the owner's Mac, and tools/store.sh, for the App Store, ask Xcode to make a profile, and only the first registers a phone`);
      }
    }
    for (const found of matches(values, SIGNING_ALLOWED)) {
      if (found.match[1] !== 'NO') hit('signing.build', path, found.line, `CODE_SIGNING_ALLOWED is given '${found.match[1]}': every build but tools/phone.sh's passes NO`);
    }

    if (workflow) checkWorkflow(path, values, hit);
    if (!path.endsWith('.swift')) continue;

    const swift = readSwift(text);

    // (g) The map engine: imported and named only in the kit's Map/ and Tour/ folders.
    if (!path.startsWith(MAP_DIR) && !path.startsWith(TOUR_DIR)) {
      for (const found of matches(swift.code, /^[ \t]*(?:@[A-Za-z_]+[ \t]+)*import[ \t]+(?:(?:class|struct|enum|protocol|typealias|func|var|let)[ \t]+)?MapLibre(?![A-Za-z0-9_])/m)) {
        hit('map.import', path, found.line, 'import MapLibre outside the kit\'s Map/ and Tour/ folders');
      }
      for (const found of matches(swift.code, /(?<![A-Za-z0-9_])MLN[A-Za-z0-9_]*/)) {
        hit('map.mln', path, found.line, `${found.text}: a name of the map engine outside the kit's Map/ and Tour/ folders`);
      }
    }
    if (path === KIT_PACKAGE) checkMapPackage(path, swift, hit);
    if (path.startsWith(KIT) || path.startsWith(APP)) {
      checkMapView(path, swift, hit);
      checkMapHost(path, swift, hit);
      // (g) Where the phone is: one file asks, once, after a tap (rule map.location).
      checkLocation(path, swift, hit);
      // (g) The profile inside the app, and the one notice (rule phone.install).
      checkInstall(path, swift, hit);
    }
    // (g) Tour code names the network only in its guard (and in part 2's live tour).
    if (isTourCode(path) && !TOUR_NETWORK_FILES.has(path)) {
      for (const [pattern, what] of NETWORK) {
        for (const found of matches(swift.code, pattern)) hit('tour.network', path, found.line, `the network in tour code outside Tour/TourNetwork.swift: ${what}`);
      }
    }

    // (c) Who may read the live files and the site's, the debug tour's files included (rule net.caller).
    if (isViewCode(path) || isTourCode(path)) checkCallers(path, swift, hit);
    // (k) What is sent, and what is kept to be able to (rules net.server, phone.keys, phone.age, core.server, core.card).
    if (isViewCode(path) || isTourCode(path) || path.startsWith(CORE)) checkSent(path, swift, hit);
    if (isViewCode(path) || isTourCode(path) || path.startsWith(CORE)) checkSharing(path, swift, hit);

    if (isViewCode(path)) {
      // (b) No text in quotes in a view; in the names file, names only.
      for (const literal of swift.literals) {
        if (path === THIS_PHONE && !literal.interpolated && THIS_PHONE_NAMES.has(literal.value)) {
          continue;
        }
        if (path === THIS_INSTALL && !literal.interpolated && THIS_INSTALL_WORDS.has(literal.value)) {
          continue;
        }
        if (path === THIS_APP && !literal.interpolated && [CARD_BUNDLE, STORM_SETTING].includes(literal.value)) continue;
        // (k) What is sent and kept: the literals of the pieces, each held whole.
        if (SENT_RULES.has(path) && !literal.interpolated && isInSent(path, swift, literal.line)) continue;
        // (i) The widgets' own name in iOS, and the line of the Info.plist that names the shared folder.
        if (path === WIDGET_LOCK && !literal.interpolated && literal.value === WIDGET_KIND) continue;
        if (path === WIDGET_HOME && !literal.interpolated && [WIDGET_HOME_KIND, WIDGET_HOME_WORD, WIDGET_LOOK_WORDS.get('homeLook')].includes(literal.value)) continue;
        if (path === WIDGET_LOOKS && !literal.interpolated && [...WIDGET_LOOK_KINDS, WIDGET_HOME_WORD, ...WIDGET_LOOK_WORDS.values()].includes(literal.value)) continue;
        if (path === SHARED_PLACE && !literal.interpolated && literal.value === WIDGET_GROUP_KEY) continue;
        // (c) The live fetcher: its headers alone, no address, nothing put in.
        if (path === LIVE_FETCHER) {
          if (literal.interpolated || !LIVE_FETCHER_WORDS.has(literal.value)) {
            hit('net.literal', path, literal.line, `"${literal.value}" is not one of ${[...LIVE_FETCHER_WORDS].join(', ')}${literal.interpolated ? ' (it puts a value in)' : ''}`);
          }
          continue;
        }
        // (c) The site's fetcher: its headers alone, no address.
        if (path === SITE_FETCHER) {
          if (literal.interpolated || !SITE_FETCHER_WORDS.has(literal.value)) {
            hit('net.literal', path, literal.line, `"${literal.value}" is not one of ${[...SITE_FETCHER_WORDS].join(', ')}${literal.interpolated ? ' (it puts a value in)' : ''}`);
          }
          continue;
        }
        // (g) The map's names file: names of the committed styles, the export's
        // placeholders and the paths of the map's committed files, and nothing put in.
        if (path === MAP_NAMES) {
          if (MAP_ADDRESSES.some((one) => one.literal === literal.value)) continue;
          if (ADDRESS_LITERAL.test(literal.value)) {
            if (!mapAllowed.has(literal.value)) hit('map.address', path, literal.line, `"${literal.value}" is not one of the site's own addresses the map may hold`);
            continue;
          }
          if (literal.interpolated) {
            hit('map.names', path, literal.line, `"${literal.value}" puts a value in: the map's names are written whole`);
          } else if (!mapAllowed.has(literal.value)) {
            hit('map.names', path, literal.line, `"${literal.value}" is not a source, layer or image of ${MAP_STYLE_FILES.join(' or ')}, a placeholder of ${EXPORT_STYLE}, a program of ${MAP_PROGRAMS}, or the path below Map/ of a file committed under ${MAP_FILE_FOLDERS.map((folder) => folder.slice(MAP_DIR.length)).join(', ')}`);
          }
          continue;
        }
        // (g) The map engine's settings: its own lines, each held by the rule below.
        if (path === MAP_ENGINE) continue;
        if (path !== NAMES) {
          hit('words.literal', path, literal.line, `a string literal in a view: "${literal.value}"`);
        } else if (literal.interpolated || !NAME_LITERAL.test(literal.value)) {
          hit('words.names', path, literal.line, `"${literal.value}" is not a plain name (a-z, 0-9 and dots)`);
        }
      }
      // (b) Text is made in one file, and there only from a ShownText's characters.
      for (const found of matches(swift.code, TEXT_MAKER)) {
        const rest = swift.code.slice(found.match.index).replace(/\s+/g, '');
        if (path !== SHOWN) hit('words.text', path, found.line, 'Text( outside Shell/Shown.swift');
        else if (!TEXT_VERBATIM.test(rest)) hit('words.text', path, found.line, 'Text( that is not Text(verbatim:');
      }
      for (const found of matches(swift.code, WORD_TABLES)) {
        hit('words.table', path, found.line, `a view names the word table ${found.text}`);
      }
      if (path !== SHOWN) {
        for (const found of matches(swift.code, DRAWN)) {
          hit('words.drawn', path, found.line, 'drawnString outside Shell/Shown.swift');
        }
      }
      const sharedForms = [...formSpans(swift.uncommented, WIDGET_FORMS.filter(([file]) => file === path).map((one) => one[1])), ...sentSpans(path, swift)];
      for (const [pattern, what] of VIEW_SYSTEM_WORDS) {
        for (const found of matches(swift.code, pattern)) {
          // (i) The two words the editor of the Home Screen's widget takes from iOS's own kind of text.
          if (sharedForms.some(([from, to]) => found.match.index >= from && found.match.index < to)) continue;
          // (g) Map/MapResources.swift turns a file into text in one form, and no other file does.
          if (what === STRING_MAKER) {
            // (c) Nor any other text than the tag the phone kept, inside the fetcher's own tag (net.fetch, FORM_TAG_TYPE).
            if (path === LIVE_FETCHER && formSpans(swift.code, [FORM_TAG_TYPE]).some(([from, to]) => found.match.index >= from && found.match.index < to)) continue;
            const oneForm = RESOURCE_TEXT_FORM.test(swift.code.slice(found.match.index));
            if (path === MAP_RESOURCES && oneForm) continue;
            if (path === MAP_RESOURCES) {
              hit('map.resources', path, found.line, `${found.text}: Map/MapResources.swift turns a file into text only as String(contentsOf: <url>, encoding: .utf8)`);
            } else if (oneForm && path.startsWith(MAP_DIR)) {
              hit('map.resources', path, found.line, 'String(contentsOf:encoding:) outside Map/MapResources.swift');
            }
          }
          hit('words.system', path, found.line, `${what}: ${found.text}`);
        }
      }
      for (const [pattern, what] of VIEW_VALUE_WORDS) {
        for (const found of matches(swift.code, pattern)) if (!sharedForms.some(([from, to]) => found.match.index >= from && found.match.index < to)) hit('words.value', path, found.line, `${what} turns a value into words`);
      }
      for (const found of matches(swift.code, TYPED)) {
        if (!BINDING_BEFORE.test(swift.code.slice(0, found.match.index))) {
          hit('words.value', path, found.line, 'what was typed into search, read outside its binding ($query.typed)');
        }
      }
      // (b) The device, its clock, zone, language, files and settings: none of it is a
      // view's to read, so none of it can be drawn.
      // (c) Net/DeviceClock.swift reads the clocks and the zone in its three forms only.
      const deviceForms = path === DEVICE_CLOCK ? formSpans(swift.code, DEVICE_CLOCK_FORMS) : [];
      // (g) Shell/ThisInstall.swift names the bundle, the locale and .current inside its forms only.
      const installForms = path === THIS_INSTALL ? formSpans(swift.uncommented, THIS_INSTALL_DEVICE) : [];
      // (j) The part in Messages, and the kit's look for it, name the bundle, an address and the store inside their forms only.
      if (path === THIS_APP) installForms.push(...formSpans(swift.uncommented, [FORM_HAS_CARD, FORM_HAS_ALERTS]));
      if (path.startsWith(CARD)) installForms.push(...formSpans(swift.uncommented, CARD_FORMS.filter(([file]) => file === path).map((one) => one[1])));
      // (i) And the widgets, with the folder they share with the app.
      installForms.push(...formSpans(swift.uncommented, WIDGET_FORMS.filter(([file]) => file === path).map((one) => one[1])));
      // (k) And what is sent and kept, inside its pieces.
      installForms.push(...sentSpans(path, swift));
      for (const [pattern, what] of [...CLOCK_ZONE, ...VIEW_DEVICE]) {
        if (STORE_FILES.has(path) && what === SETTINGS_STORE) continue;
        if (path === THIS_PHONE && what === THIS_PHONE_READS) continue;
        if (path === KEPT_FILES && KEPT_READS.has(what)) continue;
        if (path === PHONE_SETTINGS && (what === URL_NAME || what === 'UIApplication')) continue;
        if (path === DEVICE_CLOCK) {
          for (const found of matches(swift.code, pattern)) {
            const at = found.match.index;
            if (!deviceForms.some(([from, to]) => at >= from && at < to)) {
              hit('device.clock', path, found.line, `${what}: Net/DeviceClock.swift reads the device only as Date().timeIntervalSince1970, ProcessInfo.processInfo.systemUptime and TimeZone.autoupdatingCurrent.identifier.utf8`);
            }
          }
          continue;
        }
        // (g) Map/MapResources.swift alone may name the bundle and a URL (rule map.resources).
        const resource = what === BUNDLE_NAME || what === URL_NAME;
        if (path === MAP_RESOURCES && resource) continue;
        for (const found of matches(swift.code, pattern)) {
          if (installForms.some(([from, to]) => found.match.index >= from && found.match.index < to)) continue;
          if (path.startsWith(MAP_DIR) && (resource || path === MAP_RESOURCES)) {
            hit('map.resources', path, found.line, resource ? `${what} outside Map/MapResources.swift` : `Map/MapResources.swift names the bundle, URL and one file read, and nothing else of the device: ${what}`);
          }
          hit('view.device', path, found.line, `a view reads the device: ${what}`);
        }
      }
      // (b) Laid out from the room the window gives, never from the device or for one phone.
      for (const [pattern, what] of VIEW_LAYOUT) {
        for (const found of matches(swift.code, pattern)) hit('view.layout', path, found.line, `a view lays itself out by ${what}`);
      }
      for (const found of path.startsWith(NET_DIR) ? [] : matches(swift.code, VIEW_NUMBER)) {
        if (Number(found.text.replace(/_/g, '')) >= SCREEN_SIZED) {
          hit('view.layout', path, found.line, `${found.text}: a length the size of a screen (lay out from the room the window gives)`);
        }
      }
      if (path === LIVE_FETCHER) checkLiveFetcher(path, swift, hit);
      else if (path === SITE_FETCHER) checkSiteFetcher(path, swift, hit);
      else if (path === SERVER_FETCHER) checkSentNetwork(path, swift, 'view.network', hit);
      else if (path === PHONE_ONLINE) checkPhoneOnline(path, swift, hit);
      else if (path === KEPT_FILES) checkKeptFiles(path, swift, hit);
      else if (path === MAP_ENGINE) checkMapEngine(path, swift, hit);
      else if (path === MAP_NAMES || path === MAP_RESOURCES) checkMapLinks(path, swift, hit);
      else if (path === PHONE_SETTINGS) checkPhoneSettings(path, swift, hit);
      else checkNetwork(path, swift, 'view.network', hit);
      if (path.startsWith(NET_DIR)) {
        for (const [pattern, what] of NET_LOG) {
          for (const found of matches(swift.code, pattern)) hit('net.log', path, found.line, `${found.text.trim()}: ${what} in Net/, which writes nothing anywhere`);
        }
        // (c) Net/ imports nothing that draws, so the rule of a length the size of a screen,
        // which it is not read for, could hide nothing there.
        const modules = NET_IMPORTS.get(path) ?? NET_IMPORTS_OTHER;
        for (const found of matches(swift.code, NET_IMPORT)) {
          if (!modules.has(found.match[1])) hit('net.import', path, found.line, `${found.text.trim()}: this file of Net/ imports ${[...modules].join(', ')} alone`);
        }
      }
      checkUnsafe(path, swift, hit);
    }

    if (path.startsWith(KIT) || path.startsWith(APP) || path.startsWith(CARD) || path.startsWith(WIDGET_DIR)) {
      // (b) The kit and the app see SnowlightCore only through what it makes public.
      for (const found of matches(swift.code, PRIVATE_IMPORT)) {
        hit('view.import', path, found.line, `${found.text}: an attribute that sees past what SnowlightCore makes public`);
      }
    }

    if (isTourCode(path)) {
      // (e) The tour is outside the words rules, so none of it may reach a release build.
      const outside = outsideDebug(swift.code);
      if (outside !== null) hit('tour.debug', path, outside.line, `the debug tour must be wholly inside #if DEBUG: ${outside.what}`);
      // (b) The tour is held to code.unsafe too, but for the measure's one read of the footprint.
      checkUnsafe(path, swift, hit);
    }

    if (path.startsWith(CORE)) {
      // (b) Only Words/ makes a ShownText; a screen model types no word.
      if (!path.startsWith(CORE_WORDS)) {
        for (const [pattern, what] of SHOWN_MAKERS) {
          for (const found of matches(swift.code, pattern)) hit('core.showntext', path, found.line, what);
        }
      }
      // (b) No text leaves SnowlightCore but a ShownText's characters and what was typed.
      checkPublicSurface(path, swift.code, hit);
      if (path.startsWith(CORE_SCREENS)) {
        for (const literal of swift.literals) {
          hit('core.screenliteral', path, literal.line, `a string literal in a screen model: "${literal.value}"`);
        }
      }
      // (b) The app's formats join the site's words and the app words, and type none.
      if (path === APP_FORMAT) {
        for (const literal of swift.literals) {
          hit('appformat.literal', path, literal.line, `a string literal in the app's formats: "${literal.value}" (an app word belongs in AppWords.swift)`);
        }
      }
      // (c) Purity.
      for (const found of matches(swift.code, /^[ \t]*(?:@[A-Za-z_]+[ \t]+)*import[ \t]+([^\n]*)$/m)) {
        const module = found.match[1].trim();
        if (module !== 'Foundation') hit('core.import', path, found.line, `import ${module}`);
      }
      for (const [pattern, what] of [...CLOCK_ZONE, ...ENVIRONMENT]) {
        for (const found of matches(swift.code, pattern)) hit('core.device', path, found.line, `the device's clock or zone: ${what}`);
      }
      for (const [pattern, what] of CORE_HOST) {
        for (const found of matches(swift.code, pattern)) hit('core.device', path, found.line, `the machine: ${what}`);
      }
      checkMachinePaths(path, swift, 'core.device', hit);
      // (c), (j), (k) Seven files of SnowlightCore make addresses, each in its own forms, and one reads an invitation's.
      if (path === SITE_FILES) checkSiteFiles(path, swift, hit);
      else if (path === LIVE_ADDRESS) checkLiveAddress(path, swift, hit);
      else if (path === SCHOOL_LINK) checkSchoolLink(path, swift, hit);
      else if (path === SITE_PAGES) checkSitePages(path, swift, files, hit);
      else if (path === CARD_LINK) checkCardLink(path, swift, hit);
      else if (path === SERVER_ADDRESS || path === JOIN_LINK || path === INVITE_LINK) checkSentNetwork(path, swift, 'core.network', hit);
      else checkNetwork(path, swift, 'core.network', hit);
      checkUnsafe(path, swift, hit);
      for (const [pattern, what] of CORE_FORMATTER) {
        for (const found of matches(swift.code, pattern)) hit('core.formatter', path, found.line, `${what}: ${found.text}`);
      }
      for (const [pattern, what] of CORE_PATTERN) {
        for (const found of matches(swift.code, pattern)) hit('core.pattern', path, found.line, `a pattern engine or a Unicode-wide test: ${what}`);
      }
      for (const [pattern, what] of CORE_CRASH) {
        for (const found of matches(swift.code, pattern)) hit('core.crash', path, found.line, `a crash path: ${what}`);
      }
    }

    const coreTest = path.startsWith(CORE_TESTS);
    const uiTest = path.startsWith(UI_TESTS);
    if (coreTest || uiTest) {
      // (c) In the tests, one file may read this machine's clock, zone and environment.
      // The UI tests have no such file: they read the screen, their own bundle and the
      // app they start (XCUIApplication), and nothing else of the machine.
      if (uiTest || !path.endsWith(`/${THIS_MACHINE}`)) {
        for (const [pattern, what] of [...CLOCK_ZONE, ...ENVIRONMENT]) {
          for (const found of matches(swift.code, pattern)) hit('tests.device', path, found.line, `${what} outside ${THIS_MACHINE}`);
        }
      }
      // No test starts a process, reads the user's folders or a path of the machine,
      // ThisMachineTests.swift included: the fixtures come from the tests' own bundle. One file
      // may start one, and by an exit test alone (JUDGE_STOPS).
      for (const [pattern, what] of TEST_HOST) {
        if (path === JUDGE_STOPS && pattern === CHILD_PROCESS[0]) continue;
        for (const found of matches(swift.code, pattern)) hit('tests.device', path, found.line, `the machine: ${what}`);
      }
      checkMachinePaths(path, swift, 'tests.device', hit);
      // No test reads the network, ThisMachineTests.swift included.
      checkNetwork(path, swift, 'tests.network', hit);
      if (coreTest) {
        for (const found of matches(swift.code, /^[ \t]*(?:@[A-Za-z_]+[ \t]+)*import[ \t]+([^\n]*)$/m)) {
          const module = found.match[1].trim();
          if (path === JUDGE_STOPS && module === 'Testing') continue;
          if (!TEST_IMPORTS.includes(module)) hit('tests.import', path, found.line, `import ${module}: a test imports only ${TEST_IMPORTS.join(', ')}`);
        }
      }
      // Every test runs on every machine: none is skipped, none is kept from a platform.
      for (const found of matches(swift.code, /(?<![A-Za-z0-9_])XCTSkip[A-Za-z]*/)) {
        hit('tests.skip', path, found.line, `${found.text}: a test that may be skipped`);
      }
      // Swift Testing's ways to leave a test out, or to let it fail: a trait, or a known issue.
      for (const found of matches(swift.code, /@(?:Test|Suite)\s*\(|(?<![A-Za-z0-9_])(?:withKnownIssue(?![A-Za-z0-9_])|(?:Test|Case)\.cancel\s*\()/)) {
        hit('tests.skip', path, found.line, `${found.text}: a test with traits or arguments, or one that may be left out`);
      }
      // JUDGE_STOPS asks the platform once, in one form, which holds a Bool and no test.
      const asked = path === JUDGE_STOPS ? swift.code.replace(JUDGE_PLATFORM, '\n'.repeat(5)) : swift.code;
      for (const found of matches(asked, /^[ \t]*#(?:if|elseif)(?![A-Za-z0-9_])/m)) {
        hit('tests.skip', path, found.line, 'a test file with #if: the same tests must run on Linux and on macOS');
      }
      if (path !== JUDGE_STOPS) {
        for (const found of matches(swift.code, path === JUDGE_TESTS ? JUDGE_ASKED_BUT_TO_PICK : JUDGE_ASKED)) {
          hit('tests.skip', path, found.line, `${found.text}: a test that asks which platform it runs on, and so may leave itself out there`);
        }
      }
    }
  }

  checkIgnored(files, hit);
  checkDuoWindow(files, hit);
  checkMapRate(files, hit);
  checkWidget(files, hit);
  checkCard(files, hit);
  checkAlertsPart(files, hit);
  checkLocationSentence(files, hit);
  checkAppWords(files, banned, hit);
  checkFamilies(files, hit);
  checkLiveSite(files, hit);
  checkMapAddresses(files, hit);
  checkTestCount(files, hit, TEST_FILES, TEST_COUNT);
  checkTestCount(files, hit, UI_TESTS, UI_TEST_COUNT);
  return hits;
}

/** (g) Rule map.location in one Swift file of the kit or the app. */
function checkLocation(path, swift, hit) {
  if (path !== PHONE_LOCATION) {
    const drawsMap = path.startsWith(MAP_DIR) || path.startsWith(TOUR_DIR);
    for (const pattern of [LOCATION_NAMES, LOCATION_TYPES, ...(drawsMap ? [] : [LOCATION_IMPORT])]) {
      for (const found of matches(swift.code, pattern)) {
        hit('map.location', path, found.line, `${found.text.trim()}: only Pick/PhoneLocation.swift asks where the phone is, after a tap`);
      }
    }
    return;
  }
  for (const found of matches(swift.code, LOCATION_NEVER)) {
    hit('map.location', path, found.line, `${found.text}: the phone's place is read once, after a tap, and nothing more of it is asked for`);
  }
  for (const [name, form, what] of LOCATION_FORMS) {
    const spans = formSpans(swift.code, [form]);
    if (spans.length !== 1) hit('map.location', path, 0, `it must hold ${what} once, not ${spans.length} times`);
    for (const found of matches(swift.code, name)) {
      const at = found.match.index;
      if (!spans.some(([from, to]) => at >= from && at < to)) hit('map.location', path, found.line, `${found.text} outside its one form: ${what}`);
    }
  }
}

/** (g) Pick/PhoneSettings.swift: its one line, once, and nothing else of the device or the network (rule view.settings). */
function checkPhoneSettings(path, swift, hit) {
  const spans = formSpans(swift.code, [PHONE_SETTINGS_FORM]);
  if (spans.length !== 1) hit('view.settings', path, 0, `it must hold the address of the app's page in iOS Settings once (URL(string: UIApplication.openSettingsURLString)), not ${spans.length} times`);
  for (const found of matches(swift.code, PHONE_SETTINGS_NAMES)) {
    const at = found.match.index;
    if (!spans.some(([from, to]) => at >= from && at < to)) hit('view.settings', path, found.line, `${found.text} outside its one form, URL(string: UIApplication.openSettingsURLString)`);
  }
  for (const [pattern, what] of NETWORK) {
    if (what === 'a URL made from text') continue;
    for (const found of matches(swift.code, pattern)) hit('view.network', path, found.line, `the network: ${what}`);
  }
}

/** (g) Rule phone.install in one Swift file of the kit or the app. */
function checkInstall(path, swift, hit) {
  if (path !== THIS_INSTALL) {
    const spans = path === SHOWN ? formSpans(swift.code, [NOTICE_WORDS]) : [];
    // The alerts of the server's: their two files in the kit, inside their pieces, and the debug tour's one file.
    if (path === TOUR_ALERTS) spans.push(...matches(swift.code, NOTICE_NAMES).filter((found) => !/Remote/.test(found.text)).map((found) => [found.match.index, found.match.index + 1]));
    if (path === ALERT_SCHOOL || path === PHONE_NOTICES) spans.push(...sentSpans(path, swift), ...formSpans(swift.code, [/^import UserNotifications$/m]));
    if (path === SHOWN && spans.length > 2) hit('phone.install', path, 0, 'the words of a notice are given once, in one function');
    for (const found of matches(swift.code, NOTICE_NAMES)) {
      if (spans.some(([from, to]) => found.match.index >= from && found.match.index < to)) continue;
      hit('phone.install', path, found.line, `${found.text}: only Shell/ThisInstall.swift makes a notice, the one that says this copy of the app stops opening, and only the kit's Alerts/ hears of the server's`);
    }
    for (const literal of swift.literals) {
      if (/mobileprovision/i.test(literal.value)) hit('phone.install', path, literal.line, `"${literal.value}": only Shell/ThisInstall.swift reads the profile inside the app`);
    }
    return;
  }
  for (const [name, form, what, times = 1] of INSTALL_FORMS) {
    const spans = formSpans(swift.uncommented, [form]);
    if (spans.length !== times) hit('phone.install', path, 0, `it must hold ${what} ${times === 1 ? 'once' : `${times} times`}, not ${spans.length} times`);
    for (const found of matches(swift.code, name)) {
      const at = found.match.index;
      if (!spans.some(([from, to]) => at >= from && at < to)) hit('phone.install', path, found.line, `${found.text.trim()} outside its one form: ${what}`);
    }
  }
}

/** (g) Rule map.location in project.yml: the one sentence, whole and once, and no other location key. */
function checkLocationSentence(files, hit) {
  const text = files.get('ios/project.yml');
  if (typeof text !== 'string') return;
  const lines = withoutComments('ios/project.yml', text).split('\n');
  let held = 0;
  lines.forEach((line, index) => {
    if (!/NSLocation|UIBackgroundModes/.test(line)) return;
    if (line.trim() === LOCATION_SENTENCE) held += 1;
    else hit('map.location', 'ios/project.yml', index + 1, `'${line.trim()}' is not the app's one location line (${LOCATION_SENTENCE})`);
  });
  if (held !== 1) hit('map.location', 'ios/project.yml', 0, `the sentence iOS asks for the phone's place with is there ${held} times, not once: ${LOCATION_SENTENCE}`);
  const photos = lines.map((line) => line.trim()).filter((line) => /NSPhotoLibrary/.test(line));
  if (photos.length !== 1 || photos[0] !== PHOTO_SENTENCE) hit('view.share', 'ios/project.yml', 0, `the photos are asked for with '${photos.join("', '")}', not with the one line ${PHOTO_SENTENCE}`);
}

/** The app's one orientation line in project.yml: upright alone. The Duo's inner screen does not
 * follow it (Apple, "Prepare your app for iPhone Duo"), so it needs no other. */
const ORIENTATION_LINE = 'INFOPLIST_KEY_UISupportedInterfaceOrientations: UIInterfaceOrientationPortrait';

/** (h) Rule duo.window. */
function checkDuoWindow(files, hit) {
  for (const [path, text] of files) {
    if (typeof text !== 'string' || !/\.(?:yml|plist|xcconfig)$/.test(path)) continue;
    withoutComments(path, text).split('\n').forEach((line, index) => {
      if (/UIRequiresFullScreen/.test(line)) hit('duo.window', path, index + 1, `'${line.trim()}': with it the open iPhone Duo draws the app scaled, not on its whole inner screen`);
      if (/UISupportedInterfaceOrientations/.test(line) && line.trim() !== ORIENTATION_LINE) hit('duo.window', path, index + 1, `'${line.trim()}' is not the app's one orientation line (${ORIENTATION_LINE})`);
    });
  }
  const project = files.get('ios/project.yml');
  if (typeof project === 'string' && withoutComments('ios/project.yml', project).split(ORIENTATION_LINE).length !== 2) {
    hit('duo.window', 'ios/project.yml', 0, `the app's orientation line is not there once: ${ORIENTATION_LINE}`);
  }
}

/** The app's own Info.plist where project.yml builds it: this key and no other, since Xcode has no setting for it. With the
 * extensions CARD_OPENS takes its place, and says the key too. */
const APP_PLIST = `${APP}Info.plist`;
const RATE_KEY = 'CADisableMinimumFrameDurationOnPhone';
const APP_PLIST_LINE = 'INFOPLIST_FILE: App/Info.plist';

/** (g) Rule map.rate. */
function checkMapRate(files, hit) {
  for (const path of [APP_PLIST, CARD_OPENS]) {
    const text = files.get(path);
    if (typeof text !== 'string') continue;
    if (!new RegExp(`<key>${RATE_KEY}</key>\\s*<true\\s*/>`).test(text)) hit('map.rate', path, 0, `it does not say ${RATE_KEY}, so an iPhone draws the map 60 times a second`);
    if (path === APP_PLIST && text.split('<key>').length !== 2) hit('map.rate', path, 0, `it says more than ${RATE_KEY}: every other key is a setting in project.yml`);
  }
  const project = files.get('ios/project.yml');
  if (typeof project === 'string' && withoutComments('ios/project.yml', project).split(APP_PLIST_LINE).length !== 2) {
    hit('map.rate', 'ios/project.yml', 0, `the app's own Info.plist is not there once: ${APP_PLIST_LINE}`);
  }
}

/** (i) Rule widget.lock. */
function checkWidget(files, hit) {
  for (const [path, text] of files) {
    if (path.startsWith(WIDGET_DIR) && !WIDGET_FILES.has(path)) hit('widget.lock', path, 0, `the widgets' folder holds ${[...WIDGET_FILES].map((one) => one.slice(WIDGET_DIR.length)).join(', ')} and no other file`);
    if (path.endsWith('.entitlements') && path !== WIDGET_GROUP && path !== PUSH_RIGHTS) hit('widget.lock', path, 0, "an entitlements file that is neither the widgets' own nor what the app asks for with alerts");
    if (typeof text !== 'string') continue;
    if (path.endsWith('.swift') && (path.startsWith(KIT) || path.startsWith(APP) || path.startsWith(CARD))) {
      const swift = readSwift(text);
      const spans = formSpans(swift.uncommented, WIDGET_FORMS.filter(([file]) => file === path).map((one) => one[1]));
      for (const found of matches(swift.code, WIDGET_NAMES)) {
        if (spans.some(([from, to]) => found.match.index >= from && found.match.index < to)) continue;
        if (path === LOCK_WIDGETS && /import\s+$/.test(swift.code.slice(0, found.match.index))) continue;
        hit('widget.lock', path, found.line, `${found.text}: named outside Shell/LockWidgets.swift, which alone has the widgets drawn anew, and Net/SharedPlace.swift, which alone finds the shared folder`);
      }
      if (path !== NIGHT_FILES && path !== NIGHT_PICTURES) {
        for (const found of matches(swift.code, /(?<![A-Za-z0-9_])NightFiles(?![A-Za-z0-9_])/)) hit('widget.lock', path, found.line, "the Home Screen's pictures, used outside Net/NightFiles.swift and Map/NightPictures.swift");
      }
      if (path !== SHARED_PLACE && path !== KEPT_FILES && path !== LOCK_WIDGETS && path !== NIGHT_FILES) {
        for (const found of matches(swift.code, /(?<![A-Za-z0-9_])SharedPlace(?![A-Za-z0-9_])/)) {
          // A person's own picture of a school is read wherever it is drawn, and put there by Settings' one row.
          const rest = swift.code.slice(found.match.index);
          if (/^SharedPlace\.picture\(of:/.test(rest) || (path.startsWith(PICTURE_DIR) && /^SharedPlace\.put\(picture:/.test(rest))) continue;
          // And whether there is a folder to keep one in, for the one store of them.
          if (path === SCHOOL_PICTURES && FORM_CAN_KEEP.test(rest)) continue;
          if (/^SharedPlace\.picture\(of:/.test(rest) || (path.startsWith(PICTURE_DIR) && /^SharedPlace\.put\(picture:/.test(rest))) continue;
          hit('widget.lock', path, found.line, 'the folder shared with the widgets, used outside Net/KeptFiles.swift and Shell/LockWidgets.swift');
        }
      }
    }
  }
  const editor = /static let nightSchool = ShownText\("([^"]*)"\)/.exec(files.get(APP_WORDS_SWIFT) ?? '');
  if (editor !== null && editor[1] !== WIDGET_HOME_WORD) {
    hit('widget.lock', APP_WORDS_SWIFT, 0, `"${editor[1]}": the editor of the Home Screen's widget says "${WIDGET_HOME_WORD}" (${WIDGET_HOME}), which iOS takes from the source`);
  }
  for (const [name, word] of WIDGET_LOOK_WORDS) {
    const said = new RegExp(`static let ${name} = ShownText\\("([^"]*)"\\)`).exec(files.get(APP_WORDS_SWIFT) ?? '');
    if (said !== null && said[1] !== word) {
      hit('widget.lock', APP_WORDS_SWIFT, 0, `"${said[1]}": the editor of the Home Screen's widget says "${word}" (${WIDGET_LOOKS}), which iOS takes from the source`);
    }
  }
  for (const [path, form, what] of WIDGET_FORMS) {
    const text = files.get(path);
    if (typeof text !== 'string') continue;
    const there = formSpans(readSwift(text).uncommented, [form]).length;
    if (there !== 1) hit('widget.lock', path, 0, `${there} times, not once: ${what}`);
  }
  const holds = (path) => {
    const text = files.get(path);
    return typeof text === 'string' ? text.replace(/<[^>]*>/g, ' ').trim().replace(/\s+/g, ' ') : null;
  };
  for (const [path, whole, what] of [
    [WIDGET_GROUP, WIDGET_GROUP_HOLDS, 'one app group named after the app'],
    [WIDGET_PLIST, WIDGET_PLIST_HOLDS, "a widget's part that names the group and asks for no permission"],
    ...PRIVACY_FILES.map(([file, said]) => [file, said, 'what this bundle asks of iOS, and why']),
  ]) {
    const said = holds(path);
    if (said !== null && said !== whole) hit('widget.lock', path, 0, `it holds '${said}', not ${what} ('${whole}')`);
  }
  const linesOf = (path) => withoutComments(path, files.get(path)).split('\n').map((line) => line.trimEnd()).filter((line) => line !== '');
  if (typeof files.get(WIDGET_PROJECT) === 'string') {
    const all = linesOf(WIDGET_PROJECT);
    // The live card's line stands right after project.yml's or not at all.
    const lines = all[2] === WIDGET_CARD_LINE ? [...all.slice(0, 2), ...all.slice(3)] : all;
    WIDGET_APP_LINES.forEach((line, index) => {
      if (lines[index] !== line) hit('widget.lock', WIDGET_PROJECT, 0, `line ${index + 1} without its comments and '${WIDGET_CARD_LINE.trim()}' is '${lines[index] ?? ''}', not '${line}': it adds to the app's own target the widgets, their app group and the app's own address alone`);
    });
    for (const line of lines.slice(WIDGET_APP_LINES.length)) {
      if (!line.startsWith('    ')) hit('widget.lock', WIDGET_PROJECT, 0, `'${line.trim()}': another target, a scheme or a setting of the whole project after the widgets'`);
      if (/INFOPLIST_KEY_NS/.test(line)) hit('widget.lock', WIDGET_PROJECT, 0, `'${line.trim()}': the widgets ask for no permission`);
      if (/latest|SnowlightKit$|package: SnowlightKit/.test(line)) hit('widget.lock', WIDGET_PROJECT, 0, `'${line.trim()}': the whole kit, with the map's engine, in the widgets`);
    }
  }
  if (typeof files.get(CARD_PROJECT) === 'string') {
    const lines = linesOf(CARD_PROJECT);
    CARD_APP_LINES.forEach((line, index) => {
      if (lines[index] !== line) hit('card.extension', CARD_PROJECT, 0, `line ${index + 1} without its comments is '${lines[index] ?? ''}', not '${line}': it adds the live card to the app and nothing else`);
    });
    for (const line of lines.slice(CARD_APP_LINES.length)) {
      if (!line.startsWith('    ')) hit('card.extension', CARD_PROJECT, 0, `'${line.trim()}': another target or a setting of the whole project after the live card's`);
      if (/ENTITLEMENTS|INFOPLIST_KEY_NS/.test(line)) hit('card.extension', CARD_PROJECT, 0, `'${line.trim()}': the live card asks for no entitlement and no permission`);
    }
  }
  const plain = files.get('ios/project.yml');
  if (typeof plain === 'string') {
    withoutComments('ios/project.yml', plain).split('\n').forEach((line, index) => {
      if (WIDGET_IN_PROJECT.test(line)) hit('widget.lock', 'ios/project.yml', index + 1, `'${line.trim()}': the app alone names nothing of the two extensions or the widgets' group`);
    });
  }
}

/** The modules a test may import; JUDGE_STOPS may import Testing too. */
const TEST_IMPORTS = ['XCTest', 'Foundation', 'SnowlightCore'];

/**
 * (b) A way around the type system, in the kit, the app (the tour included) or SnowlightCore;
 * in Tour/TourMeasure.swift, raw memory only inside its one read of the footprint, written once.
 */
function checkUnsafe(path, swift, hit) {
  const reads = path === TOUR_MEASURE ? formSpans(swift.code, [TOUR_MEASURE_READ]) : [];
  for (const [pattern, what] of UNSAFE) {
    for (const found of matches(swift.code, pattern)) {
      const at = found.match.index;
      if (what === RAW_MEMORY && reads.length === 1 && at >= reads[0][0] && at < reads[0][1]) continue;
      const where = path === TOUR_MEASURE && what === RAW_MEMORY ? ' (Tour/TourMeasure.swift may use it only in its one task_info read, written once)' : '';
      hit('code.unsafe', path, found.line, `a way around the type system: ${what}${where}`);
    }
  }
}

/** (c) A string literal that is a path on this machine, such as its zone file. */
function checkMachinePaths(path, swift, rule, hit) {
  for (const literal of swift.literals) {
    if (MACHINE_PATH_LITERAL.test(literal.value)) hit(rule, path, literal.line, `a path on this machine: "${literal.value}"`);
  }
}

/** (c) The network: its types and calls, and any string literal that names an address. */
function checkNetwork(path, swift, rule, hit) {
  for (const [pattern, what] of NETWORK) {
    for (const found of matches(swift.code, pattern)) hit(rule, path, found.line, `the network: ${what}`);
  }
  for (const literal of swift.literals) {
    if (ADDRESS_LITERAL.test(literal.value)) hit(rule, path, literal.line, `the network: an address in a string, "${literal.value}"`);
  }
}

/**
 * (c) Files/SiteFiles.swift: every rule of the network but its one address and its one way to
 * make a URL, each written once in its form (rule core.address).
 */
function checkSiteFiles(path, swift, hit) {
  for (const [pattern, what] of NETWORK) {
    if (what === 'a URL made from text') continue;
    for (const found of matches(swift.code, pattern)) hit('core.network', path, found.line, `the network: ${what}`);
  }
  for (const literal of swift.literals) {
    if (ADDRESS_LITERAL.test(literal.value) && literal.value !== SITE_DATA) {
      hit('core.address', path, literal.line, `"${literal.value}" is not the site's data folder (${SITE_DATA})`);
    }
  }
  for (const [name, forms, count, what] of [
    [/(?<![A-Za-z0-9_])(?:NS)?URL\s*(?:\.\s*init\s*)?\(/, [FORM_SITE_URL], 1, 'one URL, made as URL(string: siteDataFolder + path)'],
    [/(?<![A-Za-z0-9_])siteDataFolder(?![A-Za-z0-9_])/, [FORM_SITE_FOLDER, FORM_SITE_URL], 2, `the site's data folder, written once (private let siteDataFolder = "${SITE_DATA}") and named only where the one URL is made`],
  ]) {
    const named = matches(swift.code, name);
    const spans = formSpans(swift.uncommented, forms);
    if (named.length !== count) hit('core.address', path, named[count]?.line ?? 0, `it holds ${what}: named ${named.length} times, not ${count}`);
    for (const found of named) {
      if (!spans.some(([from, to]) => found.match.index >= from && found.match.index < to)) {
        hit('core.address', path, found.line, `${found.text.trim()} outside its form: ${what}`);
      }
    }
  }
}

/**
 * (c) Files/LiveAddress.swift: every rule of the network but its two roots and its one way to make
 * a URL (rule core.address, LIVE_ADDRESS_FORMS).
 */
function checkLiveAddress(path, swift, hit) {
  for (const [pattern, what] of NETWORK) {
    if (what === 'a URL made from text') continue;
    for (const found of matches(swift.code, pattern)) hit('core.network', path, found.line, `the network: ${what}`);
  }
  for (const literal of swift.literals) {
    if (ADDRESS_LITERAL.test(literal.value) && !LIVE_ADDRESS_LITERALS.has(literal.value)) {
      hit('core.address', path, literal.line, `"${literal.value}" is not one of the two live roots the site's build names`);
    }
  }
  const paths = swift.literals.map((literal) => literal.value).filter((value) => /\.json|\//.test(value.replace(/^https:\/\/.*$/, '')));
  if (paths.join(' ') !== LIVE_PATH_TEXTS.join(' ')) hit('core.address', path, 0, `the live files' paths written here (${paths.join(', ')}) are not those the app reads (${LIVE_PATH_TEXTS.join(', ')})`);
  checkForms(path, swift, LIVE_ADDRESS_FORMS, [], 'core.address', hit);
}

/**
 * (c) Files/SchoolLink.swift: every rule of the network but the site's page and the one call it makes a
 * URL of (rule core.link, SCHOOL_LINK_FORMS).
 */
function checkSchoolLink(path, swift, hit) {
  for (const [pattern, what] of NETWORK) {
    if (what === 'a URL made from text') continue;
    for (const found of matches(swift.code, pattern)) hit('core.network', path, found.line, `the network: ${what}`);
  }
  for (const literal of swift.literals) {
    if (literal.value !== SCHOOL_PAGE && literal.value !== SCHOOL_CALL) {
      hit('core.link', path, literal.line, `"${literal.value}" is neither the site's page (${SCHOOL_PAGE}) nor the call (${SCHOOL_CALL})`);
    }
  }
  checkForms(path, swift, SCHOOL_LINK_FORMS, [], 'core.link', hit);
}

/** (j) Files/CardLink.swift: every rule of the network but the one address it makes and reads (rule core.card). */
function checkCardLink(path, swift, hit) {
  for (const [pattern, what] of NETWORK) {
    if (what === 'a URL made from text') continue;
    for (const found of matches(swift.code, pattern)) hit('core.network', path, found.line, `the network: ${what}`);
  }
  for (const literal of swift.literals) {
    if (literal.interpolated || !CARD_LINK_LITERALS.includes(literal.value)) hit('core.card', path, literal.line, `"${literal.value}" is neither the card's mark (${CARD_MARK}), nor the sign before the school's id, nor the app's own address (${CARD_IN_APP})`);
  }
  checkForms(path, swift, CARD_LINK_FORMS, [], 'core.card', hit);
}

/** (k) Whether a line lies in one of a file's pieces. */
function isInSent(path, swift, line) {
  return sentSpans(path, swift).some(([from, to]) => line >= lineAt(swift.uncommented, from) && line <= lineAt(swift.uncommented, to - 1));
}

/** (k) A file that makes or sends a call names the network inside its pieces alone. */
function checkSentNetwork(path, swift, rule, hit) {
  const spans = sentSpans(path, swift);
  for (const [pattern, what] of NETWORK) {
    for (const found of matches(swift.code, pattern)) {
      if (!spans.some(([from, to]) => found.match.index >= from && found.match.index < to)) hit(rule, path, found.line, `the network: ${what}`);
    }
  }
}

/** (k) Each piece once in its file and its names nowhere else (SENT_TEXTS, SENT_NAMES); who may send a call and hold a key. */
function checkSent(path, swift, hit) {
  const own = SENT_RULES.get(path);
  const spans = own === undefined ? [] : sentSpans(path, swift);
  if (own !== undefined) {
    for (const [file, form, what] of SENT_FORMS) {
      if (file !== path) continue;
      const there = formSpans(swift.uncommented, [form]).length;
      if (there !== 1) hit(own, path, 0, `${there} times, not once, as tools/check-ios.mjs has it (SENT_TEXTS): ${what}`);
    }
    for (const literal of swift.literals) {
      if (literal.interpolated || !isInSent(path, swift, literal.line)) hit(own, path, literal.line, `"${literal.value}" outside the pieces of this file that may hold text`);
    }
  }
  for (const [file, names, module, sample, others = []] of SENT_NAMES) {
    if (file !== path && (sample === null || others.includes(path))) continue;
    for (const found of matches(swift.code, names)) {
      if (file === path && spans.some(([from, to]) => found.match.index >= from && found.match.index < to)) continue;
      if (file === path && found.text === module && /import\s+$/.test(swift.code.slice(0, found.match.index))) continue;
      hit(SENT_RULES.get(file), path, found.line, `${found.text}: ${file === path ? 'outside the pieces of this file that may name it' : `only ${file} may name it`}`);
    }
  }
  if (path.startsWith(CORE) || SENDERS.some((folder) => path.startsWith(folder))) return;
  if (path !== SERVER_FETCHER) {
    for (const found of matches(swift.code, /(?<![A-Za-z0-9_])ServerFetcher(?![A-Za-z0-9_])/)) hit('net.caller', path, found.line, "ServerFetcher: what is sent to the app's server is sent by the kit's Alerts/ and Friends/ alone");
  }
  if (path !== PHONE_KEYS) {
    for (const found of matches(swift.code, /(?<![A-Za-z0-9_])PhoneKey(?![A-Za-z0-9_])/)) hit('phone.keys', path, found.line, "PhoneKey: the keys are read by the kit's Alerts/ and Friends/ alone");
  }
}

/** (k) Rule alerts.part. */
function checkAlertsPart(files, hit) {
  const rights = files.get(PUSH_RIGHTS);
  if (typeof rights === 'string') {
    const said = rights.replace(/<[^>]*>/g, ' ').trim().replace(/\s+/g, ' ');
    if (said !== PUSH_RIGHTS_HOLDS) hit('alerts.part', PUSH_RIGHTS, 0, `it holds '${said}', not what the app asks Apple for ('${PUSH_RIGHTS_HOLDS}')`);
  }
  const app = files.get(THIS_APP);
  if (typeof app === 'string' && formSpans(readSwift(app).uncommented, [FORM_HAS_ALERTS]).length !== 1) {
    hit('alerts.part', THIS_APP, 0, `it reads ${STORM_SETTING} of the app in one form`);
  }
  for (const [path, form, what] of OFF_FORMS) {
    const text = files.get(path);
    const there = typeof text === 'string' ? formSpans(readSwift(text).uncommented, [form]).length : 0;
    if (there !== 1) hit('alerts.part', path, 0, `${there} times, not once, as tools/check-ios.mjs has it (OFF_TEXTS): ${what}`);
  }
  if (typeof files.get(ALERTS_PROJECT) !== 'string') return;
  const lines = withoutComments(ALERTS_PROJECT, files.get(ALERTS_PROJECT)).split('\n').map((line) => line.trimEnd()).filter((line) => line !== '');
  for (let index = 0; index < Math.max(lines.length, ALERTS_APP_LINES.length); index += 1) {
    const line = ALERTS_APP_LINES[index] ?? '';
    if (lines[index] !== line) hit('alerts.part', ALERTS_PROJECT, 0, `line ${index + 1} without its comments is '${lines[index] ?? ''}', not '${line}': it adds to the app the rights alerts need and the storm card alone`);
  }
}

/** (j) Rule card.extension. */
function checkCard(files, hit) {
  for (const [path, text] of files) {
    const isCard = path.startsWith(CARD);
    if (isCard && !CARD_FILES.has(path) && !path.startsWith(CARD_ICONS)) hit('card.extension', path, 0, `the live card's folder holds ${[...CARD_FILES].map((one) => one.slice(CARD.length)).join(', ')}, its icons and no other file`);
    if (typeof text !== 'string' || !path.endsWith('.swift') || !(isCard || path.startsWith(TEXT_DIR))) continue;
    for (const [pattern, what] of CARD_NEVER) {
      for (const found of matches(readSwift(text).code, pattern)) hit('card.extension', path, found.line, `${found.text.trim()}: ${what}`);
    }
  }
  for (const [path, form, what] of CARD_FORMS) {
    const text = files.get(path);
    if (typeof text !== 'string') continue;
    const there = formSpans(readSwift(text).uncommented, [form]).length;
    if (there !== 1) hit('card.extension', path, 0, `${there} times, not once: ${what}`);
  }
  const app = files.get(THIS_APP);
  if (typeof app === 'string' && formSpans(readSwift(app).uncommented, [FORM_HAS_CARD]).length !== 1) {
    hit('card.extension', THIS_APP, 0, `it looks for ${CARD_BUNDLE} inside the app in one form, and for nothing else`);
  }
  for (const [path, whole, what] of [
    [CARD_PLIST, CARD_PLIST_HOLDS, 'it asks for no permission'],
    [CARD_OPENS, CARD_OPENS_HOLDS, "the app has one address of its own and the name of the folder it shares with its widgets, and this file gives it nothing else"],
  ]) {
    const plist = files.get(path);
    if (typeof plist !== 'string') continue;
    const holds = plist.replace(/<[^>]*>/g, ' ').trim().replace(/\s+/g, ' ');
    if (holds !== whole) hit('card.extension', path, 0, `it holds '${holds}', not '${whole}': ${what}`);
  }
}

/** (c) Whatever else would start a call, a message or a mail, and the share sheet (rules core.link, view.share). */
function checkSharing(path, swift, hit) {
  if (path !== SCHOOL_LINK) {
    for (const literal of swift.literals) {
      if (path === INVITE_LINK && literal.value === 'mailto:' && isInSent(path, swift, literal.line)) continue;
      if (CONTACT_LITERAL.test(literal.value)) hit('core.link', path, literal.line, `"${literal.value}" outside Files/SchoolLink.swift, which makes the one call`);
    }
  }
  const spans = path === SHOWN ? formSpans(swift.code, [FORM_SHARE]) : [];
  if (spans.length > 1) hit('view.share', path, 0, `the share sheet is opened ${spans.length} times in Shell/Shown.swift, not once`);
  if (path === SHOWN) {
    for (const [form, most] of FORMS_SHARE_CARD) {
      const held = formSpans(swift.code, [form]);
      if (held.length > most) hit('view.share', path, 0, `a part of the school's card is handed over ${held.length} times in Shell/Shown.swift, not ${most}`);
      spans.push(...held);
    }
  }
  if (path === NAMES) spans.push(...formSpans(swift.code, [FORM_STORY_APPS]));
  for (const found of matches(swift.code, SHARE_NAMES)) {
    const at = found.match.index;
    if (!spans.some(([from, to]) => at >= from && at < to)) {
      hit('view.share', path, found.line, `${found.text} outside its one form in Shell/Shown.swift, ShareLink(item: share.text.drawnString, subject: share.title?.text), and the school's card's (FORMS_SHARE_CARD)`);
    }
  }
}

/**
 * (c) Files/SitePages.swift: every rule of the network but its one address and its one way to make a
 * URL (rule core.address), and no page the site's own list does not have.
 */
function checkSitePages(path, swift, files, hit) {
  for (const [pattern, what] of NETWORK) {
    if (what === 'a URL made from text') continue;
    for (const found of matches(swift.code, pattern)) hit('core.network', path, found.line, `the network: ${what}`);
  }
  const typed = swift.literals.map((literal) => literal.value);
  if (typed.join(' ') !== SITE_PAGES_LITERALS.join(' ')) {
    hit('core.address', path, 0, `it holds ${typed.map((one) => `"${one}"`).join(', ')}, not the site's address and its three pages' names alone (${SITE_PAGES_LITERALS.join(', ')})`);
  }
  const spans = formSpans(swift.uncommented, [FORM_PAGE_ASKED, FORM_PAGE_URL]);
  for (const [name, count, what] of SITE_PAGES_FORMS) {
    const named = matches(swift.code, name);
    if (named.length !== count) hit('core.address', path, named[count]?.line ?? 0, `it holds ${what}: named ${named.length} times, not ${count}`);
    for (const found of named) {
      if (!spans.some(([from, to]) => found.match.index >= from && found.match.index < to)) hit('core.address', path, found.line, `${found.text.trim()} outside its form: ${what}`);
    }
  }
  const site = files.get(SITE_PAGES_SITE);
  const list = typeof site === 'string' ? SITE_PAGES_LIST.exec(site) : null;
  const pages = list === null ? [] : list[1].split(',').map((one) => one.trim());
  for (const page of SITE_PAGES_LITERALS.slice(1)) {
    if (!pages.includes(`'${page}'`)) hit('core.address', SITE_PAGES_SITE, 0, `the site's list of pages (PAGES) does not have '${page}', which Files/SitePages.swift asks for`);
  }
}

/** Where each match of the given forms lies in a text: [from, to) pairs. */
function formSpans(code, forms) {
  const spans = [];
  for (const form of forms) {
    for (const found of matches(code, form)) spans.push([found.match.index, found.match.index + found.text.length]);
  }
  return spans;
}

/**
 * (c) Net/LiveFetcher.swift: the network's names it may use, no address of its own (SnowlightCore
 * makes each), what it must hold and what it may never name.
 */
function checkLiveFetcher(path, swift, hit) {
  for (const [pattern, what] of NETWORK) {
    if (LIVE_FETCHER_NETWORK.has(what)) continue;
    for (const found of matches(swift.code, pattern)) hit('view.network', path, found.line, `the network: ${what}`);
  }
  for (const literal of swift.literals) {
    if (ADDRESS_LITERAL.test(literal.value)) hit('net.address', path, literal.line, `an address in Net/LiveFetcher.swift, "${literal.value}" (SnowlightCore's Files/LiveAddress.swift makes each)`);
  }
  checkForms(path, swift, LIVE_FETCHER_FORMS, LIVE_FETCHER_NEVER, 'net.fetch', hit);
}

/** (c) A file's names, each in its forms and as often as it may be, and the names it never holds. */
function checkForms(path, swift, forms, never, rule, hit) {
  for (const entry of forms) {
    const named = matches(entry.read === 'text' ? swift.uncommented : swift.code, entry.name);
    const spans = formSpans(swift.uncommented, entry.forms);
    const [least, most] = entry.count;
    if (named.length < least) hit(rule, path, 0, `it must hold ${entry.what}`);
    if (named.length > most) hit(rule, path, named[most].line, `${named[0].text.trim()} is named ${named.length} times, at most ${most}: ${entry.what}`);
    for (const found of named) {
      const at = found.match.index;
      if (!spans.some(([from, to]) => at >= from && at < to)) {
        hit(rule, path, found.line, `${found.text.trim()} outside its form: ${entry.what}`);
      }
    }
  }
  for (const [pattern, what] of never) {
    for (const found of matches(swift.code, pattern)) hit(rule, path, found.line, `${found.text.trim()}: ${what}`);
  }
}

/** (c) Net/SiteFetcher.swift: no address of its own and no tag (SITE_FETCHER_FORMS). */
function checkSiteFetcher(path, swift, hit) {
  for (const [pattern, what] of NETWORK) {
    if (SITE_FETCHER_NETWORK.has(what)) continue;
    for (const found of matches(swift.code, pattern)) hit('view.network', path, found.line, `the network: ${what}`);
  }
  for (const literal of swift.literals) {
    if (ADDRESS_LITERAL.test(literal.value)) hit('net.address', path, literal.line, `an address in Net/SiteFetcher.swift, "${literal.value}" (SnowlightCore's Files/SiteFiles.swift makes each)`);
  }
  checkForms(path, swift, SITE_FETCHER_FORMS, SITE_FETCHER_NEVER, 'net.fetch', hit);
}

/** (c) Net/PhoneOnline.swift: Apple's one path monitor, asked for two yeses or noes, whether it can be used and whether Low Data Mode is on (rule net.online). */
function checkPhoneOnline(path, swift, hit) {
  for (const [pattern, what] of NETWORK) {
    for (const found of matches(swift.code, pattern)) {
      if (found.text !== 'NWPathMonitor') hit('view.network', path, found.line, `the network: ${what}`);
    }
  }
  checkForms(path, swift, [
    { name: /(?<![A-Za-z0-9_])NW[A-Za-z0-9_]*/, read: 'code', forms: [FORM_MONITOR], count: [1, 1], what: 'one monitor (let monitor = NWPathMonitor())' },
    { name: /(?<![A-Za-z0-9_])path(?![A-Za-z0-9_])/, read: 'code', forms: [FORM_MONITOR_PATH], count: [3, 3], what: 'the path asked only whether it can be used and whether Low Data Mode is on (monitor.pathUpdateHandler = { path in continuation.yield(Word(isOnline: path.status != .unsatisfied, isSaving: path.isConstrained)) })' },
  ], [], 'net.online', hit);
}

/** (c) Net/KeptFiles.swift: the phone's copies, and nothing else of the disk or the network (rule net.kept). */
function checkKeptFiles(path, swift, hit) {
  checkNetwork(path, swift, 'view.network', hit);
  checkForms(path, swift, KEPT_FORMS, KEPT_NEVER, 'net.kept', hit);
}

/** (c) Who names, makes and starts the readers (rule net.caller). */
function checkCallers(path, swift, hit) {
  const code = swift.code;
  const once = (name, form, what) => {
    const named = matches(code, name);
    const spans = formSpans(code, [form]);
    if (named.length !== 1) hit('net.caller', path, named[1]?.line ?? 0, `it holds ${what}: ${named.length} times, not once`);
    for (const found of named) {
      if (!spans.some(([from, to]) => found.match.index >= from && found.match.index < to)) hit('net.caller', path, found.line, `${found.text.trim()} outside its form: ${what}`);
    }
  };
  const never = (pattern, what) => {
    for (const found of matches(code, pattern)) hit('net.caller', path, found.line, `${found.text.trim()}: ${what}`);
  };
  const makes = (type) => new RegExp(`(?<![A-Za-z0-9_])${type}\\s*(?:\\.\\s*init\\s*)?\\(`);
  if (isTourCode(path)) {
    never(READERS_NAME, 'a reader of the live files or the site\'s named in the debug tour, whose launches make no request');
    return;
  }
  if (path !== LIVE_FETCHER && path !== LIVE_SCHOOL) never(LIVE_FETCHER_NAME, 'the live fetcher named outside its own file and Net/LiveSchool.swift, the one that reads through it');
  if (path === LIVE_SCHOOL) once(makes('LiveFetcher'), FORM_LIVE_MADE, 'the one live fetcher (private let live = LiveFetcher())');
  if (path === LIVE_SCHOOL) once(makes('KeptFiles'), FORM_KEPT_FILES_MADE, "the one keeper of the phone's copies (phone = KeptFiles(in: reader == LiveReader.widget ? KeptFiles.Place.shared : KeptFiles.Place.own))");
  if (path === LIVE_SCHOOL) return;
  // (j) Its part in Messages reads through the same, one reader for all its cards, each in its form (CARD_FORMS).
  const cardSpans = [CARD_READS, WIDGET_READS].includes(path) ? [...CARD_FORMS, ...WIDGET_FORMS].filter(([file]) => file === path).flatMap(([, form]) => formSpans(code, [form])) : [];
  const outsideCard = (pattern, what) => {
    for (const found of matches(code, pattern)) {
      if (!cardSpans.some(([from, to]) => found.match.index >= from && found.match.index < to)) hit('net.caller', path, found.line, `${found.text.trim()}: ${what}`);
    }
  };
  if (path === MAP_FEED) {
    once(RECORDS_NAME, FORM_RECORDS_MADE, 'the one reader of the other schools\' records (private let records = SchoolRecords())');
    once(/(?<![A-Za-z0-9_])records\s*\.\s*start\s*\(/, FORM_RECORDS_START, 'its one start, with the feed\'s own (records.start(site: site))');
  } else if (path !== SCHOOL_RECORDS) {
    never(RECORDS_NAME, 'the reader of the other schools\' records named outside its own file and Map/MapFeed.swift, which makes and starts the one there is');
  }
  if (path !== KEPT_FILES) never(/(?<![A-Za-z0-9_])KeptFiles(?![A-Za-z0-9_])/, "the keeper of the phone's copies named outside its own file and Net/LiveSchool.swift");
  if (path === ROOT_VIEW) {
    once(makes('SiteFetcher'), /let\s+reader\s*=\s*SiteFetcher\s*\(\s*\)/, 'the one site fetcher (let reader = SiteFetcher())');
    once(makes('LiveSchool'), /_live\s*=\s*StateObject\s*\(\s*wrappedValue\s*:\s*LiveSchool\s*\(\s*site\s*:\s*reader\s*\)\s*\)/, 'the one live school (_live = StateObject(wrappedValue: LiveSchool(site: reader)))');
    once(/(?<![A-Za-z0-9_])live\s*\.\s*show\s*\(/, FORM_LIVE_SHOW, 'the one place the live school is shown a school (live.show(RootView.readsLive ? schools.chosen.home : nil))');
    once(/(?<![A-Za-z0-9_])live\s*\.\s*country\s*\(/, FORM_LIVE_COUNTRY, 'the one place the live school is told of the country\'s map (live.country(RootView.readsLive && readsCountry, page: opensPage))');
    // Pick comes back over the map where the directory has lost the school kept, and showing the live
    // school that very school makes it look anew: told from there, the two would turn for ever.
    never(/onChange\s*\(\s*of\s*:\s*readsCountry(?!\)\s*\{\s*showCountry\(\)\s*\})/, 'the country\'s map seen or not tells the live school of the map alone (.onChange(of: readsCountry) { showCountry() })');
    once(/(?:let|var|func)\s+readsCountry(?![A-Za-z0-9_])/, FORM_READS_COUNTRY, 'readsCountry, for the country\'s map or a page a live update opened with no school picked (seesCountry || (schools.chosen.hasNone && (opensLink || !showsPick)))');
    once(/(?:let|var|func)\s+readsLive(?![A-Za-z0-9_])/, FORM_READS_LIVE, 'readsLive, false on a launch of the tour (#if DEBUG return TourPlan.ofThisLaunch == nil #else return true #endif)');
    return;
  }
  outsideCard(makes('SiteFetcher'), 'a site fetcher made outside the root view');
  outsideCard(makes('LiveSchool'), 'a live school made outside the root view');
  outsideCard(/(?<![A-Za-z0-9_])live\s*\.\s*(?:show|front|country|seek)\s*\(/, 'the live school started outside the root view');
}

/**
 * (c) The two live roots and the four files Files/LiveAddress.swift names are the site's own: the
 * defaults of VITE_SNOWLIGHT_LIVE_ROOT and VITE_SNOWLIGHT_LIVE_FALLBACK in the site's build, the
 * values of the names in the site's LIVE_PATHS, exactly three, and the day's path the pipeline publishes,
 * which the second root serves by its own list (rule net.site). A site file that is not there, or no longer says so, is a hit.
 */
function checkLiveSite(files, hit) {
  const text = (path) => files.get(path) ?? null;
  const preview = text(SITE_LIVE.preview);
  if (preview === null || !new RegExp(`^[ \\t]*VITE_SNOWLIGHT_LIVE_ROOT:[^\\n]*\\|\\|[ \\t]*'${exactly(LIVE_ROOT)}'`, 'm').test(preview)) {
    hit('net.site', SITE_LIVE.preview, 0, `the site's build does not name ${LIVE_ROOT} as its live root (the default of VITE_SNOWLIGHT_LIVE_ROOT), which Files/LiveAddress.swift names`);
  }
  // The second one is the build's only where the first is the default above.
  if (preview === null || !new RegExp(`^[ \\t]*VITE_SNOWLIGHT_LIVE_FALLBACK:[^\\n]*vars\\.SNOWLIGHT_LIVE_ROOT == '${exactly(LIVE_ROOT)}'\\)[ \\t]*&&[ \\t]*'${exactly(LIVE_SECOND_ROOT)}'`, 'm').test(preview)) {
    hit('net.site', SITE_LIVE.preview, 0, `the site's build does not name ${LIVE_SECOND_ROOT} as its second live root beside ${LIVE_ROOT} (the default of VITE_SNOWLIGHT_LIVE_FALLBACK), which Files/LiveAddress.swift names`);
  }
  /** The values of the names LIVE_PATHS gives: the closings file's, and PUBLISHED_PATHS'. */
  const named = new Map();
  const config = text(SITE_LIVE.config);
  const closings = config === null ? null : /^export const LIVE_CLOSINGS_PATH = '([^'\n]*)';$/m.exec(config);
  if (closings !== null) named.set('LIVE_CLOSINGS_PATH', closings[1]);
  const generated = text(SITE_LIVE.generated);
  const start = generated === null ? -1 : generated.indexOf('export const PUBLISHED_PATHS = {');
  if (generated !== null && start >= 0) {
    const end = generated.indexOf('\n}', start);
    const block = generated.slice(start, end < 0 ? generated.length : end);
    for (const pair of block.matchAll(/^[ \t]*([A-Za-z]+): '([^'\n]*)',?$/gm)) named.set(`PUBLISHED_PATHS.${pair[1]}`, pair[2]);
  }
  const site = text(SITE_LIVE.files);
  const set = site === null ? null : /const LIVE_PATHS: ReadonlySet<string> = new Set\(\[([^\]]*)\]\);/.exec(site);
  const values = set === null
    ? null
    : set[1].split(',').map((name) => name.trim()).filter((name) => name !== '').map((name) => named.get(name) ?? `${name} (unread)`);
  if (values === null || [...values].sort().join(' ') !== [...LIVE_PATHS].sort().join(' ')) {
    hit('net.site', SITE_LIVE.files, 0, `the live files the site reads (LIVE_PATHS: ${values === null ? 'not found' : values.join(', ')}) are not the first three Files/LiveAddress.swift names (${LIVE_PATHS.join(', ')})`);
  }
  if (named.get('PUBLISHED_PATHS.liveDay') !== LIVE_DAY_PATH) {
    hit('net.site', SITE_LIVE.generated, 0, `a day's file (PUBLISHED_PATHS.liveDay: ${named.get('PUBLISHED_PATHS.liveDay') ?? 'not found'}) is not the fourth Files/LiveAddress.swift names (${LIVE_DAY_PATH})`);
  }
  for (const [name, path] of [['habits', LIVE_HABITS_PATH], ['standing', LIVE_STANDING_PATH]]) {
    const own = named.get(`PUBLISHED_PATHS.${name}`);
    if (own !== path) hit('net.site', SITE_LIVE.generated, 0, `a file of the past (PUBLISHED_PATHS.${name}: ${own ?? 'not found'}) is not where Files/LiveAddress.swift reads it (${path})`);
  }
  const parts = text(SITE_LIVE.parts);
  if (parts === null || !new RegExp(`^export const PREDICTION_PARTS = ${LIVE_PARTS};$`, 'm').test(parts) || !parts.includes('return `predictions/parts/${String(part)}.json`;')) {
    hit('net.site', SITE_LIVE.parts, 0, `the site does not cut the chances into ${LIVE_PARTS} parts at ${LIVE_PART_PATH} (PREDICTION_PARTS, partPath), as Files/LiveAddress.swift has it`);
  }
  const proxy = text(SITE_LIVE.proxy);
  const served = proxy === null ? null : /^export const LIVE_PATHS =\s*\/\^\(\?:(.*)\)\$\/;$/m.exec(proxy);
  const days = String.raw`live\/days\/\d{4}-\d{2}-\d{2}\.json`;
  if (served === null || !served[1].split('|').includes(days)) {
    hit('net.site', SITE_LIVE.proxy, 0, `the second live root does not say that it serves a day's file (LIVE_PATHS: ${days})`);
  }
  // Its list has some paths with a choice of names in them, "weather\\/(?:now|bus-hour)": each path is tried whole.
  const list = served === null ? null : new RegExp(`^(?:${served[1]})$`);
  const past = ['0', String(LIVE_PARTS - 1)].map((id) => LIVE_HABITS_PATH.replace('{id}', id)).concat(LIVE_STANDING_PATH.replace('{id}', '0123456789ab'));
  for (const path of [...LIVE_APP_PATHS, ...past]) {
    if (list === null || !list.test(path)) hit('net.site', SITE_LIVE.proxy, 0, `the second live root does not serve ${path}, which Files/LiveAddress.swift names`);
  }
}

/** The text between the parenthesis at `open` and the one that closes it. */
function argumentsAt(code, open) {
  let depth = 0;
  for (let at = open; at < code.length; at += 1) {
    if (code[at] === '(') depth += 1;
    else if (code[at] === ')') {
      depth -= 1;
      if (depth === 0) return code.slice(open + 1, at);
    }
  }
  return code.slice(open + 1);
}

/**
 * (g) For each line of Swift code (1-based), true when it sits inside the true branch of an
 * `#if DEBUG` (at any depth); false outside one and in its #else or #elseif.
 * @param {string} code Swift source with comments and the contents of strings blanked.
 * @returns {boolean[]}
 */
function debugLines(code) {
  const lines = code.split('\n');
  const inDebug = new Array(lines.length + 1).fill(false);
  const stack = [];
  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (/^#if(?![A-Za-z0-9_])/.test(line)) {
      stack.push({ debug: /^#if\s+DEBUG$/.test(line), other: false });
      return;
    }
    if (/^#elseif(?![A-Za-z0-9_])/.test(line) || /^#else(?![A-Za-z0-9_])/.test(line)) {
      if (stack.length > 0) stack[stack.length - 1].other = true;
      return;
    }
    if (/^#endif(?![A-Za-z0-9_])/.test(line)) {
      stack.pop();
      return;
    }
    inDebug[index + 1] = stack.some((frame) => frame.debug && !frame.other);
  });
  return inDebug;
}

/** (g) Where map views, their hosts and the feed's start are (rule map.host). */
function checkMapHost(path, swift, hit) {
  const debug = debugLines(swift.code);
  let made = 0;
  for (const found of matches(swift.code, MAP_HOST_CALL)) {
    if (debug[found.line]) continue;
    const call = found.text.replace(/\s+/g, '');
    const host = call.startsWith('MapHost');
    if (path !== (host ? MAP_FEED : MAP_HOST)) {
      hit('map.host', path, found.line, `${call}...) outside ${host ? 'Map/MapFeed.swift, which makes the one host' : 'Map/MapHost.swift, which makes the one view of a host'}, and outside #if DEBUG`);
      continue;
    }
    made += 1;
    if (made > 1) hit('map.host', path, found.line, `${call}...) a second time: the app has ${host ? 'one host' : 'one view a host'}`);
  }
  const starts = matches(swift.code, MAP_FEED_START);
  if (starts.length === 0) return;
  const spans = formSpans(swift.uncommented, [MAP_FEED_START_FORM]);
  starts.forEach((found, index) => {
    const at = found.match.index;
    if (index > 0 || path !== ROOT_VIEW || !spans.some(([from, to]) => at >= from && at < to)) {
      hit('map.host', path, found.line, 'the map feed started other than once, in the root view, with a school chosen or the country with none, and never on a launch of the picture tour');
    }
  });
}

/** (g) Map/MapEngine.swift: its own lines and no other (rule map.engine). */
function checkMapEngine(path, swift, hit) {
  const plain = MAP_ENGINE_PLAIN.filter((line) => MAP_ENGINE_NAMES.test(line));
  const seen = new Map([...MAP_ENGINE_LINES, ...plain].map((line) => [line, 0]));
  swift.uncommented.split('\n').forEach((raw, index) => {
    const line = raw.trim();
    if (seen.has(line)) seen.set(line, seen.get(line) + 1);
    else if (line !== 'import MapLibre' && MAP_ENGINE_NAMES.test(line)) hit('map.engine', path, index + 1, `'${line}' is not one of the file's own lines`);
  });
  for (const [line, times] of seen) if (times !== 1) hit('map.engine', path, 0, `'${line}' is there ${times} times, not once`);
  const lines = swift.uncommented.split('\n').map((line) => line.trim()).filter((line) => line !== '');
  if (!`\n${lines.join('\n')}\n`.includes(`\n${MAP_ENGINE_PLAIN.join('\n')}\n`)) hit('map.engine', path, 0, 'what each request passes through (PlainRanges) is not in its one form: a piece of a file, and only a piece, asked for unzipped');
}

/** (g) The two files of Map/ that hold an address or make a link of one (rules map.address, map.resources). */
function checkMapLinks(path, swift, hit) {
  const links = matches(swift.code, MAP_LINK);
  links.forEach((found, index) => {
    const at = found.match.index;
    const whole = swift.code.slice(at, at + 'URL(string: address)'.length);
    if (path !== MAP_RESOURCES || index > 0 || !MAP_LINK_FORM.test(whole)) hit('map.resources', path, found.line, 'a URL made from text other than once, in Map/MapResources.swift, as URL(string: address)');
  });
  for (const [pattern, what] of NETWORK) {
    if (what === 'a URL made from text') continue;
    for (const found of matches(swift.code, pattern)) hit('view.network', path, found.line, `the network: ${what}`);
  }
  if (path === MAP_RESOURCES) {
    for (const literal of swift.literals) if (ADDRESS_LITERAL.test(literal.value)) hit('view.network', path, literal.line, `the network: an address in a string, "${literal.value}"`);
  }
}

/** (g) The site still holds the addresses the map does (rule map.address), read beside the tree. */
function checkMapAddresses(files, hit) {
  if (typeof files.get(MAP_NAMES) !== 'string') return;
  for (const { literal, site } of MAP_ADDRESSES) {
    if (site === null) continue;
    const text = files.get(site[0]);
    if (typeof text !== 'string' || !text.includes(site[1])) hit('map.address', site[0], 0, `the site does not hold ${site[1].trim()}, which Map/MapNames.swift holds as ${literal}`);
  }
}

/**
 * (g) What a literal of Map/MapNames.swift may be (rule map.names, M3 2.4): a source id, a
 * layer id or an image name of the committed dark.json or light.json; a placeholder that
 * export-style.mjs writes into them (`const NAME = 'snowlight-...:/';`); a program of the
 * light's shaders (Map/Glow/glow.msl); or the path, below Map/, of a file committed under
 * Map/Styles/, Map/Fonts/ or Map/Glow/.
 * @param {Map<string, string | null>} files
 * @returns {Set<string>}
 */
function mapNamesAllowed(files) {
  const allowed = new Set();
  for (const style of MAP_STYLE_FILES) {
    const text = files.get(style);
    if (typeof text !== 'string') continue;
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    if (parsed === null || typeof parsed !== 'object') continue;
    for (const id of Object.keys(parsed.sources ?? {})) allowed.add(id);
    for (const found of JSON.stringify(parsed.layers ?? []).matchAll(/\["get","([a-z_]+)"\]/g)) allowed.add(found[1]);
    for (const layer of Array.isArray(parsed.layers) ? parsed.layers : []) {
      if (typeof layer?.id === 'string') allowed.add(layer.id);
      const image = layer?.layout?.['icon-image'];
      if (typeof image === 'string') allowed.add(image);
    }
  }
  const exporter = files.get(EXPORT_STYLE);
  if (typeof exporter === 'string') {
    for (const found of exporter.matchAll(PLACEHOLDER_CONST)) allowed.add(found[1]);
  }
  const programs = files.get(MAP_PROGRAMS);
  if (typeof programs === 'string') {
    for (const found of programs.matchAll(PROGRAM_NAME)) allowed.add(found[1]);
  }
  for (const path of files.keys()) {
    if (MAP_FILE_FOLDERS.some((folder) => path.startsWith(folder))) allowed.add(path.slice(MAP_DIR.length));
  }
  return allowed;
}

/**
 * (g) A map view is made only from style text, init(frame:styleJSON:) (rule map.view): a
 * call of MLNMapView( or SnowlightMapView( (or their .init), and a super.init( in the
 * subclass's own file, whose arguments do not name styleJSON:, are refused; so are the
 * names styleURL (init(frame:) loads MapLibre's default style by it) and reloadStyle (it
 * reloads by address).
 */
function checkMapView(path, swift, hit) {
  const calls = [/(?<![A-Za-z0-9_])(?:MLNMapView|SnowlightMapView)\s*(?:\.\s*init\s*)?\(/];
  if (path === MAP_VIEW_FILE) calls.push(/(?<![A-Za-z0-9_.])super\s*\.\s*init\s*\(/);
  for (const pattern of calls) {
    for (const found of matches(swift.code, pattern)) {
      const args = argumentsAt(swift.code, found.match.index + found.match[0].length - 1);
      if (!/(?<![A-Za-z0-9_])styleJSON\s*:/.test(args)) {
        hit('map.view', path, found.line, `${found.text.replace(/\s+/g, '')}...) without styleJSON: (a map view is made only by init(frame:styleJSON:))`);
      }
    }
  }
  // (i) The maker of the Home Screen's pictures takes a file, in its one form (NIGHT_FORMS).
  const night = path === NIGHT_PICTURES ? formSpans(swift.uncommented, WIDGET_FORMS.filter(([file]) => file === path).map((one) => one[1])) : [];
  for (const found of matches(swift.code, /(?<![A-Za-z0-9_])(?:styleURL|reloadStyle)(?![A-Za-z0-9_])/)) {
    if (night.some(([from, to]) => found.match.index >= from && found.match.index < to)) continue;
    hit('map.view', path, found.line, `${found.text}: a style loaded by address`);
  }
}

/**
 * (g) The kit's manifest holds the map engine's package line exactly as pinned, once, and
 * no other package fetched by address (rule map.package).
 */
function checkMapPackage(path, swift, hit) {
  const lines = swift.uncommented.split('\n');
  let pinned = 0;
  for (const found of matches(swift.code, /\.\s*package\s*\(/)) {
    const line = lines[found.line - 1].trim();
    if (line === MAP_PACKAGE_LINE) pinned += 1;
    else if (!LOCAL_PACKAGE_LINE.test(line)) hit('map.package', path, found.line, `'${line}' is not the pinned map package line (${MAP_PACKAGE_LINE})`);
  }
  if (pinned !== 1) hit('map.package', path, 0, `the pinned map package line is there ${pinned} times, not once`);
}

/**
 * (b) SnowlightCore's public surface hands out no text. Every declaration marked public
 * (or open) is read from the word to the start of its body or its value, across the lines
 * of its parameters, and must name no type that holds text, but for the two allowed:
 * `ShownText.drawnString` and `SearchQuery.typed`. A public property states its type, so
 * the check can read it. A public extension or protocol makes its members public without
 * the word, so neither is written in SnowlightCore. The cases of a public enum are public
 * too, so none carries text.
 */
function checkPublicSurface(path, code, hit) {
  const keyword = /(?<![A-Za-z0-9_.])(?:public|open(?=\s+(?:class|func|var|let|subscript|init|override|static|final|extension)(?![A-Za-z0-9_])))(?![A-Za-z0-9_])/g;
  for (const found of code.matchAll(keyword)) {
    const start = found.index;
    const alias = /^(?:public|open)\s+(?:[a-z]+\s+)*typealias(?![A-Za-z0-9_])/.test(code.slice(start, start + 120));
    let depth = 0;
    let end = start;
    for (; end < code.length; end += 1) {
      const c = code[end];
      if (c === '(' || c === '[') depth += 1;
      else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
      else if (depth === 0 && (c === '{' || c === '\n')) break;
      else if (depth === 0 && c === '=' && !alias && code[end + 1] !== '=' && !'!<>='.includes(code[end - 1] ?? '')) break;
    }
    const head = code.slice(start, end).replace(/\s+/g, ' ').trim();
    const line = lineAt(code, start);
    const kind = /(?:^|\s)(let|var|func|init|subscript|struct|enum|class|protocol|extension|typealias|actor|case|associatedtype)(?![A-Za-z0-9_])/.exec(head);
    if (kind === null) continue;
    if (kind[1] === 'extension' || kind[1] === 'protocol') {
      hit('core.publicstring', path, line, `a public ${kind[1]} makes its members public without the word; write public on each member: ${head}`);
      continue;
    }
    const named = /(?:let|var)\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(head);
    const name = named === null ? '' : named[1];
    if ((kind[1] === 'let' || kind[1] === 'var') && !head.slice(named === null ? 0 : named.index).includes(':')) {
      hit('core.publicstring', path, line, `a public property must state its type, so this check can read it: ${head}`);
    }
    if (STRING_TYPE.test(head) && !PUBLIC_TEXT.has(`${path} ${name}`)) {
      hit('core.publicstring', path, line, `text in SnowlightCore's public surface: ${head}`);
    }
    if (kind[1] === 'enum') {
      const open = code.indexOf('{', end);
      if (open < 0) continue;
      let level = 0;
      let close = code.length;
      for (let k = open; k < code.length; k += 1) {
        if (code[k] === '{') level += 1;
        else if (code[k] === '}') {
          level -= 1;
          if (level === 0) {
            close = k;
            break;
          }
        }
      }
      const body = code.slice(open, close);
      for (const cased of matches(body, /^[ \t]*(?:indirect[ \t]+)?case[ \t]+[A-Za-z_][^\n]*$/m)) {
        if (STRING_TYPE.test(cased.text)) {
          hit('core.publicstring', path, lineAt(code, open) + cased.line - 1, `a case of a public enum carries text: ${cased.text.trim()}`);
        }
      }
    }
  }
}

/**
 * (c) The tests counted from their source equal the committed count, so a test that goes
 * missing is seen. Every XCTest test is an instance method `func test...()`; one marked
 * private or static is never run, so it is refused. A Swift Testing test (JUDGE_STOPS) is
 * written `@Test func test...()`, so it is counted too, and there one without the `@Test`, which
 * is never run, is refused. Twice: the core tests, counted in
 * test-count.txt, and the UI tests, which run on one machine only, in ui-test-count.txt.
 */
function checkTestCount(files, hit, folder, countFile) {
  let count = 0;
  let any = false;
  for (const [path, text] of files) {
    if (!path.startsWith(folder) || !path.endsWith('.swift') || typeof text !== 'string') continue;
    any = true;
    const code = readSwift(text).code;
    count += matches(code, /(?<![A-Za-z0-9_])func\s+test[A-Za-z0-9_]*\s*\(\s*\)/).length;
    for (const found of matches(code, /(?<![A-Za-z0-9_])(?:private|fileprivate|static|class)\s+(?:@[A-Za-z_]+\s+)*func\s+test[A-Za-z0-9_]*\s*\(/)) {
      hit('tests.count', path, found.line, `a test method that XCTest never runs: ${found.text}`);
    }
    for (const found of matches(code, /@Test(?![A-Za-z0-9_])(?! func test[A-Za-z0-9_]*\(\))/)) {
      hit('tests.count', path, found.line, 'a Swift Testing test not written @Test func test...(), so not counted');
    }
    if (path === JUDGE_STOPS) {
      for (const found of matches(code, /(?<!@Test )(?<![A-Za-z0-9_])func\s+test[A-Za-z0-9_]*\s*\(\s*\)/)) {
        hit('tests.count', path, found.line, `a test method that Swift Testing never runs: ${found.text}`);
      }
    }
  }
  if (!any) return;
  const committed = files.get(countFile);
  if (typeof committed !== 'string') {
    hit('tests.count', countFile, 0, `the committed count of tests is missing; the source holds ${count}`);
    return;
  }
  const numbers = committed.split('\n').map((line) => line.trim()).filter((line) => line !== '' && !line.startsWith('#'));
  if (numbers.length !== 1 || !/^[0-9]+$/.test(numbers[0])) {
    hit('tests.count', countFile, 0, 'the count file must hold one whole number (lines that start with # are notes)');
  } else if (Number(numbers[0]) !== count) {
    hit('tests.count', countFile, 0, `the committed count is ${numbers[0]} and the source holds ${count} tests`);
  }
}

/**
 * (a) A setting or key that holds a team, and what follows it: Xcode's build setting (for
 * every kit or one), XcodeGen's attribute, the app's own setting (SNOWLIGHT_TEAM, which
 * ios/Local.xcconfig gives), an export's or a tool's team id, an entitlements file's and a
 * profile's keys (the team's name is a person's name on a free team); assigned with = or :,
 * as a property list's key and its string, or as codesign prints a key and its value
 * ([Key] ... [Value] [String] ...). Read in the whole text of every file (checkPrivate).
 */
const TEAM_SETTING = /(?<![A-Za-z0-9_.-])(DEVELOPMENT_TEAM|DevelopmentTeam|SNOWLIGHT_TEAM|TeamIdentifier|TeamName|com\.apple\.developer\.team-identifier|team[_-]?id)(?:\[[^\]\n]*\])?["']?[ \t]*(?:[=:]|<\/key>\s*<(?:string|array)>\s*(?:<string>)?|\s*\[Value\]\s*(?:\[Array\]\s*)?\[String\])[ \t]*([^\n]*)/i;
/** A reference, the one value a team setting may be given: $(NAME), ${NAME}, $name, or \$( in a here-document. */
const TEAM_REFERENCE = /^\\?\$/;

/** The value a team setting is given: a quoted value whole, else its first word. */
function teamValue(rest) {
  const text = rest.trim();
  const quoted = /^(["'])(.*?)\1/.exec(text);
  if (quoted !== null) return quoted[2].trim();
  return text.split(/[\s<,;]/)[0].replace(/\\$/, '');
}

/** A provisioning profile's setting, an export's list of them, or a profile's own keys. (a) */
const PROFILE_NAMES = /(?<![A-Za-z0-9_])(?:PROVISIONING_PROFILE[A-Z_]*|provisioningProfiles|ProvisionedDevices|ProvisionsAllDevices|AppIDName)(?![A-Za-z0-9_])/;

/**
 * (a) The one name of a profile that three files may write, and how: the key of the list of phones,
 * whose being there tells a copy that stops from one of the App Store (Files/InstallEnd.swift), and the
 * same key with an empty list in the made-up profiles of the tour and the tests. No phone is ever in one.
 */
const PHONES_KEY_FILES = new Map([
  ['ios/SnowlightCore/Sources/SnowlightCore/Files/InstallEnd.swift', /^[^P]*"<key>ProvisionedDevices<\/key>"\.utf8[^P]*$/],
  [`${TOUR_DIR}TourInstall.swift`, /^[^P]*"<key>ProvisionedDevices<\/key><array\/><key>ExpirationDate[^P]*$/],
  ['ios/SnowlightCore/Tests/SnowlightCoreTests/InstallEndTests.swift', /^[^P]*"<key>ProvisionedDevices<\/key><array\/>"$/],
]);

/** (a) What asks Xcode to make a profile or register a phone: the two scripts that sign alone may. */
const PROVISIONING_FLAGS = /-allowProvisioning(?:Updates|DeviceRegistration)(?![A-Za-z0-9_])/;
/** (a) A value given to CODE_SIGNING_ALLOWED; only NO is ever given. */
const SIGNING_ALLOWED = /(?<![A-Za-z0-9_$(])CODE_SIGNING_ALLOWED["']?[ \t]*[=:][ \t]*["']?([^\s"',;)]*)/;

/** (a) The values read in the whole text of every file (checkPrivate). */
const TEAM_LINE = /team/i;
/**
 * Ten capital letters and digits standing alone (a team may be letters only); a - before it
 * does not hide it, as in ${OWNER:-<team>}.
 */
const TEAM_SHAPED = /(?<![A-Za-z0-9_])(?=[A-Z0-9]*[A-Z])[A-Z0-9]{10}(?![A-Za-z0-9_-])/;
/** An App ID's prefix, which is the team: <team>.com.snowlightmap..., as an entitlements file, a profile and codesign write it. */
const APP_ID_PREFIX = /(?<![A-Za-z0-9_.-])[A-Z0-9]{10}\.(?:com|org|net|\*)(?![A-Za-z0-9_-])/;
/** The separate identifier of the phone builds, which anyone holding a team id can check against it. */
const PHONE_APP_ID = /com\.snowlightmap\.phone\.[0-9a-f]{10}(?![A-Za-z0-9])/;
/** A signing identity as codesign and Xcode print it, which names its person. */
const IDENTITY_NAME = /(?:Apple|iPhone|Mac) (?:Development|Developer|Distribution): \p{L}/u;
/** A free team's name as Xcode shows it: the person's own name, then (Personal Team). */
const PERSONAL_TEAM = /(?<![\p{L}\p{M}])\p{Lu}[\p{L}\p{M}'\u2019.-]*(?: \p{Lu}[\p{L}\p{M}'\u2019.-]*)* \(Personal Team\)/u;
const PHONE_UDID = /(?<![0-9A-Fa-f-])[0-9A-Fa-f]{8}-[0-9A-Fa-f]{16}(?![0-9A-Fa-f-])/;
const DEVICE_LINE = /udid|device|destination|(?<![A-Za-z])id=|ecid|serial/i;
const DEVICE_ID = /(?<![0-9A-Fa-f-])(?:[0-9A-Fa-f]{40}|[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12})(?![0-9A-Fa-f-])/;
/** A phone's ECID or serial number, as devicectl and Finder print them. */
const ECID_VALUE = /(?<![A-Za-z0-9_])"?(?:ecid|ECID|Ecid)"?\s*[:=]\s*"?(?:0x)?[0-9A-Fa-f]{8,}/;
const SERIAL_VALUE = /(?<![A-Za-z0-9_])"?(?:serialNumber|SerialNumber|serial_number|serial number|Serial Number|Serial number)"?\s*[:=]\s*"?[0-9A-Z]{8,}/;
/** A device's own name, "<Name>'s iPhone", accented names included. */
const DEVICE_NAME = /(?<![\p{L}\p{M}])(?!(?:Apple|Snowlight)['\u2019]s )\p{Lu}[\p{L}\p{M}]+['\u2019]s (?:iPhone|iPad|iPod|Mac|MacBook|Apple Watch)(?![\p{L}\p{M}])/u;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

/** An address of a domain kept for examples (RFC 2606), or an image's scale suffix (name@2x.png). */
function isPlaceholderAddress(address) {
  const domain = address.slice(address.indexOf('@') + 1).toLowerCase();
  return /(?:^|\.)example\.(?:com|org|net)$/.test(domain) || /\.(?:example|invalid|test|localhost)$/.test(domain) || /^[0-9]+x\./.test(domain);
}

/**
 * (a) The values that are never committed, read in a file's whole text, comments, ios/README.md
 * and this file included: a team setting given anything but a reference; a team value on a
 * line that says team; an App ID's prefix, which is the team; the phone builds' separate
 * identifier; a signing identity or a personal team, which name a person; an iPhone's UDID
 * anywhere, and an older UDID or a CoreDevice identifier on a line about a device; a phone's
 * ECID or serial number; a phone's own name ("<Name>'s iPhone"); an email address, which is
 * how an Apple ID is written, unless it is a placeholder.
 */
function checkPrivate(path, text, hit) {
  for (const found of matches(text, TEAM_SETTING)) {
    const value = teamValue(found.match[2]);
    if (value !== '' && !TEAM_REFERENCE.test(value)) {
      hit('signing.team', path, found.line, `${found.match[1]} is given '${value}': a team is only ever a reference, $(SNOWLIGHT_TEAM), whose value ios/Local.xcconfig holds`);
    }
  }
  text.split('\n').forEach((line, index) => {
    const number = index + 1;
    if (TEAM_LINE.test(line) && TEAM_SHAPED.test(line)) {
      hit('signing.team', path, number, 'a team value (ten capital letters and digits) on a line that says team');
    }
    if (APP_ID_PREFIX.test(line)) hit('signing.team', path, number, "an App ID's prefix, which is the team");
    if (PHONE_APP_ID.test(line)) hit('signing.team', path, number, "the phone builds' separate identifier, which a team id can be checked against");
    if (IDENTITY_NAME.test(line)) hit('signing.identity', path, number, "a signing identity, which names its person");
    if (PERSONAL_TEAM.test(line)) hit('signing.identity', path, number, "a personal team's name, which is a person's name");
    if (PHONE_UDID.test(line)) hit('signing.device', path, number, "an iPhone's UDID");
    if (DEVICE_LINE.test(line) && DEVICE_ID.test(line)) hit('signing.device', path, number, "a device's id on a line about a device");
    if (ECID_VALUE.test(line) || SERIAL_VALUE.test(line)) hit('signing.device', path, number, "a phone's ECID or serial number");
    if (DEVICE_NAME.test(line)) hit('signing.device', path, number, "a device's own name, such as <Name>'s iPhone");
    for (const found of line.matchAll(EMAIL)) {
      if (path === INVITE_LINK && found[0] === OUR_MAIL) continue;
      if (!isPlaceholderAddress(found[0])) hit('signing.email', path, number, 'an email address, which is how an Apple ID is written (a placeholder uses example.com)');
    }
  });
}

/**
 * (a) What ios/.gitignore must keep out of every commit, each tested as git tests it: the
 * owner's settings file and any file whose name starts with it (a copy being written), the
 * build's folder (its logs name the signing identity, its derived data holds the profile)
 * and the project XcodeGen makes (Xcode keeps the Mac's user name in it).
 */
const MUST_IGNORE = [
  { name: 'Local.xcconfig', folder: false },
  { name: 'Local.xcconfig.new', folder: false },
  { name: 'out', folder: true },
  { name: 'Snowlight.xcodeproj', folder: true },
  { name: 'SnowlightWithWidget.xcodeproj', folder: true },
];

/**
 * One line of an ignore file as git reads it, or null for a blank line or a comment:
 * whether it takes a name back (!), whether it names folders only (a trailing /), and its
 * pattern as a regular expression over the path below the file's folder.
 */
function ignoreLine(raw) {
  let line = raw.replace(/(?<!\\)\s+$/, '');
  if (line === '' || line.startsWith('#')) return null;
  const negated = line.startsWith('!');
  if (negated) line = line.slice(1);
  const folderOnly = line.endsWith('/');
  if (folderOnly) line = line.slice(0, -1);
  const anchored = line.includes('/');
  if (line.startsWith('/')) line = line.slice(1);
  let source = '';
  for (let at = 0; at < line.length; at += 1) {
    const one = line[at];
    if (one === '\\' && at + 1 < line.length) {
      at += 1;
      source += line[at].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    } else if (line.startsWith('**/', at)) {
      source += '(?:.*/)?';
      at += 2;
    } else if (line.startsWith('/**', at) && at + 3 === line.length) {
      source += '/.*';
      at += 2;
    } else if (line.startsWith('**', at)) {
      source += '.*';
      at += 1;
    } else if (one === '*') {
      source += '[^/]*';
    } else if (one === '?') {
      source += '[^/]';
    } else if (one === '[') {
      const end = line.indexOf(']', at + 2);
      if (end < 0) {
        source += '\\[';
      } else {
        const inside = line.slice(at + 1, end).replace(/^!/, '^').replace(/\\/g, '\\\\');
        source += `[${inside}]`;
        at = end;
      }
    } else {
      source += one.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    }
  }
  return { negated, folderOnly, pattern: new RegExp(anchored ? `^${source}$` : `(?:^|/)${source}$`) };
}

/**
 * (a) ios/.gitignore keeps ignoring what MUST_IGNORE names: the last line that matches each
 * must ignore it, as git reads the file (a later !, such as !*.xcconfig or !*, takes it back).
 * CI never has Local.xcconfig, so only this rule sees the line go.
 */
function checkIgnored(files, hit) {
  const text = files.get(IOS_GITIGNORE);
  const lines = typeof text === 'string' ? text.split('\n').map(ignoreLine).filter((line) => line !== null) : [];
  for (const { name, folder } of MUST_IGNORE) {
    let ignored = false;
    for (const line of lines) {
      if (line.folderOnly && !folder) continue;
      if (line.pattern.test(name)) ignored = !line.negated;
    }
    if (!ignored) {
      hit('signing.ignore', IOS_GITIGNORE, 0, `ios/.gitignore must ignore ${name}${folder ? '/' : ''} (the owner's team, the signing identity's name and the Mac's user name stay on the Mac)`);
    }
  }
}

/** Ways a workflow could reach a secret, or run with the rights that hold them. (a) */
const WORKFLOW_SECRETS = [
  [/(?<![A-Za-z0-9_-])secrets(?![A-Za-z0-9_-])/, 'the secrets context, in any form'],
  [/(?<![A-Za-z0-9_-])github\s*(?:\.\s*token|\[\s*["']token)/, "the run's own token"],
  [/GITHUB_TOKEN/, "the run's own token"],
  [/(?<![A-Za-z0-9_-])toJSON\s*\(\s*github\s*\)/, 'the whole github context, which holds the token'],
  [/(?<![A-Za-z0-9_-])pull_request_target(?![A-Za-z0-9_-])/, "a trigger that runs a fork's change with this repository's rights"],
];

/** The zone names that are UTC by another name. (c) */
const UTC_NAMES = /^:?(?:UTC|UCT|GMT|GMT0|GMT[+-]0|Zulu|Universal|Greenwich|Z|Etc\/(?:UTC|UCT|GMT|GMT0|GMT[+-]0|Zulu|Universal|Greenwich))$/i;

/**
 * (a) An iOS workflow: no secrets (but the four of ios-store.yml, in its locked parts alone), standard runners only, GitHub's own three actions only,
 * read-only permissions. The file is read line by line, so every place the words runs-on,
 * uses, permissions and secrets appear is checked, wherever and however they are written:
 * a form this reader does not follow (a quoted key, a flow mapping, the word inside a
 * value) is refused, never passed. So are the YAML forms that could spell a key or a value
 * in other characters: an escape by number, and a tag.
 */
function checkWorkflow(path, values, hit) {
  const open = path === STORE_WORKFLOW ? checkStore(path, values, hit) : values;
  for (const [pattern, what] of WORKFLOW_SECRETS) {
    for (const found of matches(open, pattern)) hit('workflow.secrets', path, found.line, `a workflow reaches for a secret: ${what}`);
  }
  // No workflow but the App Store's signs (M6): the phone script runs only as its dry run or its proof, never
  // through open.command, and Xcode is never asked to make a profile or register a phone.
  for (const found of matches(values, PROVISIONING_FLAGS)) {
    hit('workflow.signing', path, found.line, `${found.text}: CI never asks Xcode to make a profile or register a phone`);
  }
  for (const found of matches(values, /(?<![A-Za-z0-9_-])open\.command(?![A-Za-z0-9_-])/)) {
    hit('workflow.signing', path, found.line, 'open.command in a workflow: it writes the owner\'s settings file and opens Xcode');
  }
  for (const found of matches(values, /phone\.sh(?![A-Za-z0-9_-])([^\n;&|)`]*)/)) {
    if (!/(?:^|\s)--(?:dry-run|prove-include)(?=\s|["']|$)/.test(found.match[1])) {
      hit('workflow.signing', path, found.line, 'tools/phone.sh in a workflow without --dry-run or --prove-include: CI never builds for a phone or signs');
    }
  }
  for (const found of matches(open, /store\.sh(?![A-Za-z0-9_-])([^\n;&|)`]*)/)) {
    if (!/^\s+archive\s*$/.test(found.match[1])) hit('workflow.signing', path, found.line, "tools/store.sh in a workflow other than to build (archive): only the locked step of ios-store.yml signs and sends");
  }
  for (const found of matches(values, /\\[xuU][0-9A-Fa-f]/)) {
    hit('workflow.syntax', path, found.line, 'an escape by number, which can spell any key or value in other characters');
  }
  for (const found of matches(values, /!!|!</)) {
    hit('workflow.syntax', path, found.line, 'a YAML tag, which can turn a value into another');
  }
  const lines = values.split('\n');
  const plain = (value) => value.trim().replace(/^(["'])(.*)\1$/, '$2');
  let permissions = null;
  lines.forEach((line, index) => {
    const number = index + 1;
    for (let k = 0; k < (line.match(/(?<![A-Za-z0-9_-])runs-on(?![A-Za-z0-9_-])/g) ?? []).length; k += 1) {
      const runner = /^\s*runs-on\s*:(.*)$/.exec(line);
      if (runner === null) {
        hit('runner.label', path, number, 'runs-on in a form this guard does not read (a quoted key, a flow mapping, or the word in a value)');
      } else if (!RUNNERS.includes(plain(runner[1]))) {
        hit('runner.label', path, number, `runs-on '${plain(runner[1])}' is not one of ${RUNNERS.join(', ')}`);
      }
    }
    for (let k = 0; k < (line.match(/(?<![A-Za-z0-9_-])uses(?![A-Za-z0-9_-])/g) ?? []).length; k += 1) {
      const action = /^\s*(?:-\s+)?uses\s*:(.*)$/.exec(line);
      if (action === null) {
        hit('workflow.uses', path, number, 'uses in a form this guard does not read (a quoted key, a flow mapping, or the word in a value)');
      } else if (!ACTIONS.includes(plain(action[1]))) {
        hit('workflow.uses', path, number, `uses '${plain(action[1])}' is not one of ${ACTIONS.join(', ')}`);
      }
    }
    if (/(?<![A-Za-z0-9_-])permissions(?![A-Za-z0-9_-])/.test(line) && !/^permissions\s*:/.test(line)) {
      hit('workflow.permissions', path, number, 'permissions set by a job, or written in a form this guard does not read');
    }
    const top = /^permissions\s*:(.*)$/.exec(line);
    if (top !== null) {
      permissions = { number, inline: top[1].trim(), block: [] };
      for (let k = index + 1; k < lines.length && /^(\s|$)/.test(lines[k]); k += 1) {
        if (lines[k].trim() !== '') permissions.block.push(lines[k].trim());
      }
    }
  });
  if (permissions === null) {
    hit('workflow.permissions', path, 0, 'no top-level permissions; it must be contents: read');
  } else if (permissions.inline !== '' || permissions.block.length !== 1 || permissions.block[0] !== 'contents: read') {
    hit('workflow.permissions', path, permissions.number, 'permissions must be exactly contents: read');
  }
  checkTestZones(path, lines, hit);
}

/**
 * (a) The App Store's workflow (rule workflow.store): each of its locked parts is there once, line for
 * line, and in its place: what starts it before its jobs, and the key removed last. Returns the text
 * without them, in which every rule of a workflow then holds, so a secret or an upload in any other
 * place is refused.
 */
function checkStore(path, values, hit) {
  const lines = values.split('\n').map((line) => line.trimEnd());
  const full = lines.map((line, index) => index).filter((index) => lines[index] !== '');
  const open = [...lines];
  for (const [what, block] of STORE_BLOCKS) {
    const starts = full.map((_, at) => at).filter((at) => block.every((line, k) => lines[full[at + k]] === line));
    if (starts.length !== 1) {
      hit('workflow.store', path, 0, `${what}: ${starts.length === 0 ? 'not there line for line' : 'there more than once'} (STORE_BLOCKS)`);
      continue;
    }
    for (let k = 0; k < block.length; k += 1) open[full[starts[0] + k]] = '';
    // What follows may not go on inside it: another branch, trigger, value or step's key.
    const next = full[starts[0] + block.length];
    const indent = (line) => line.length - line.trimStart().length;
    const most = indent(block[0]) + (block[0] === '  upload:' ? 2 : 0);
    if (next !== undefined && indent(lines[next]) > most) hit('workflow.store', path, next + 1, `${what}: it goes on past its locked lines`);
    if (block === STORE_BLOCKS.at(-1)[1] && starts[0] + block.length !== full.length) hit('workflow.store', path, full[starts[0]] + 1, `${what}: a step comes after it`);
  }
  open.forEach((line, index) => {
    if (/^on\s*:|^["']on["']|^\S*(?:concurrency|env|defaults)\s*:/.test(line)) hit('workflow.store', path, index + 1, 'a second trigger, or a setting for the whole workflow, outside its locked parts');
    if (/^ {2}\S/.test(line) && !/^ {2}contents: read$/.test(line)) hit('workflow.store', path, index + 1, 'a job beside the two');
    if (/upload-artifact|cache|continue-on-error/i.test(line)) hit('workflow.store', path, index + 1, 'an artifact, a cache or a fault let pass: nothing of a signed build leaves the machine but to Apple');
  });
  return open.join('\n');
}

/**
 * (a) The App Store's secrets are plain secrets of the repository, which any workflow could name, so
 * no other workflow does (rule workflow.store): not one of the four, nor all secrets at once, nor one
 * by a name worked out while it runs. The iOS workflows are held to more (workflow.secrets).
 */
const STORE_SECRETS_ELSEWHERE = [
  [/(?<![A-Za-z0-9_])(?:APP_STORE_(?:KEY_ID|ISSUER_ID|KEY_P8)|APPLE_TEAM_ID)(?![A-Za-z0-9_])/i, "one of the App Store's secrets"],
  [/toJSON\s*\(\s*secrets\s*\)/i, 'every secret at once'],
  [/(?<![A-Za-z0-9_-])secrets\s*:\s*["']?inherit/i, 'every secret handed on'],
  [/(?<![A-Za-z0-9_-])secrets\s*(?:\[|\.\s*\*)/i, 'a secret by a name worked out'],
];

function checkStoreSecretsElsewhere(path, text, hit) {
  for (const [pattern, what] of STORE_SECRETS_ELSEWHERE) {
    for (const found of matches(text, pattern)) hit('workflow.store', path, found.line, `${what}, which only ios-store.yml may reach`);
  }
}

/**
 * (c) Every Swift test run in an iOS workflow states its zone in its own step: TZ and
 * SNOWLIGHT_EXPECT_ZONE, the same name, and not UTC by any name. Without the second,
 * ThisMachineTests has nothing to compare and the run would pass on a UTC clock.
 */
function checkTestZones(path, lines, hit) {
  const indent = (line) => line.length - line.trimStart().length;
  lines.forEach((line, index) => {
    if (!/(?<![A-Za-z0-9_-])swift\s+test(?![A-Za-z0-9_-])/.test(line)) return;
    // The step that holds the line: the nearest list item at or above it, not deeper.
    let first = index;
    while (first > 0 && !(/^\s*-\s/.test(lines[first]) && indent(lines[first]) <= indent(line))) first -= 1;
    let last = first + 1;
    while (last < lines.length && (lines[last].trim() === '' || indent(lines[last]) > indent(lines[first]))) last += 1;
    const step = lines.slice(first, last).join('\n');
    const value = (name) => {
      const found = new RegExp(`(?:^|[\\s"'{,])${name}["']?\\s*[:=]\\s*["']?([^\\s"',}]*)`, 'm').exec(step);
      return found === null ? null : found[1];
    };
    const zone = value('TZ');
    const expected = value('SNOWLIGHT_EXPECT_ZONE');
    if (zone === null || expected === null) {
      hit('workflow.zone', path, index + 1, 'a Swift test run whose step does not set both TZ and SNOWLIGHT_EXPECT_ZONE');
    } else if (zone !== expected) {
      hit('workflow.zone', path, index + 1, `a Swift test run with TZ ${zone} and SNOWLIGHT_EXPECT_ZONE ${expected}: they must be the same zone`);
    } else if (zone === '' || UTC_NAMES.test(zone)) {
      hit('workflow.zone', path, index + 1, `a Swift test run under '${zone}', which is UTC: the tests never run on a UTC clock`);
    }
  });
}

/**
 * (b) The words only the app has: the literals of AppWords.swift are exactly the lines of
 * app-words.txt, each marked approved or pending with where that was said, and none uses
 * a word the site bans, an exclamation mark, an em dash or an emoji.
 * The month exemption (M1 4.2a): the site bans "may", and lets the month pass only before a
 * day; here the word "May" passes the pattern `may` only as AppWords.months[4], the fifth
 * line of the one table of the 12 names in calendar order (`monthTableHolds`).
 */
function checkAppWords(files, banned, hit) {
  const swift = files.get(APP_WORDS_SWIFT);
  const list = files.get(APP_WORDS_LIST);
  if (swift === undefined && list === undefined) return;
  if (typeof swift !== 'string') {
    hit('appwords.list', APP_WORDS_SWIFT, 0, 'the list of app words exists and AppWords.swift does not');
    return;
  }
  if (typeof list !== 'string') {
    hit('appwords.list', APP_WORDS_LIST, 0, 'AppWords.swift exists and its list does not');
    return;
  }

  /** @type {Array<{ line: number, words: string, who: string }>} */
  const listed = [];
  list.split('\n').forEach((raw, index) => {
    if (raw.trim() === '' || raw.startsWith('#')) return;
    if (/[ \t]$/.test(raw)) {
      hit('appwords.format', APP_WORDS_LIST, index + 1, 'no line may end in a space or a tab: write words with a space at either end as a quoted string');
      return;
    }
    const parts = raw.split('\t');
    if (parts.length !== 3 || !['approved', 'pending'].includes(parts[0]) || parts[1].trim() === '' || parts[2] === '') {
      hit('appwords.format', APP_WORDS_LIST, index + 1, 'a line must be: approved or pending, a tab, who or where, a tab, the words');
      return;
    }
    let words = parts[2];
    if (words.startsWith('"')) {
      // The quoted form: a JSON string of the raw characters, with no backslash.
      let read = null;
      try {
        read = JSON.parse(words);
      } catch {
        read = null;
      }
      if (!words.endsWith('"') || words.length < 2 || words.includes('\\') || typeof read !== 'string' || read === '') {
        hit('appwords.format', APP_WORDS_LIST, index + 1, 'quoted words must be a JSON string of the raw characters: not empty, with no backslash');
        return;
      }
      words = read;
    } else if (words.startsWith(' ')) {
      hit('appwords.format', APP_WORDS_LIST, index + 1, 'words may not start with a space: write words with a space at either end as a quoted string');
      return;
    }
    listed.push({ line: index + 1, words, who: parts[1] });
  });

  const typed = readSwift(swift).literals;
  for (const literal of typed) {
    if (literal.interpolated || literal.value.includes('\\')) {
      hit('appwords.list', APP_WORDS_SWIFT, literal.line, `"${literal.value}" must be plain text, with no escape and nothing put in`);
    }
  }
  const count = (items) => {
    const counts = new Map();
    for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
    return counts;
  };
  const typedCounts = count(typed.map((literal) => literal.value));
  const listedCounts = count(listed.map((entry) => entry.words));
  for (const literal of typed) {
    if ((listedCounts.get(literal.value) ?? 0) !== typedCounts.get(literal.value)) {
      hit('appwords.list', APP_WORDS_SWIFT, literal.line, `"${literal.value}" is not in ${APP_WORDS_LIST} the same number of times`);
    }
  }
  for (const entry of listed) {
    if (!typedCounts.has(entry.words)) {
      hit('appwords.list', APP_WORDS_LIST, entry.line, `"${entry.words}" is listed and is not in AppWords.swift`);
    }
  }

  const words = new Map();
  for (const literal of typed) words.set(literal.value, { path: APP_WORDS_SWIFT, line: literal.line });
  for (const entry of listed) if (!words.has(entry.words)) words.set(entry.words, { path: APP_WORDS_LIST, line: entry.line });
  const monthsHold = monthTableHolds(swift, typed, listed);
  for (const [text, where] of words) {
    for (const [label, pattern] of banned) {
      // The month exemption: only the word "May", only for the pattern `may`, only as the table's fifth name.
      if (text === 'May' && pattern === 'may' && monthsHold) continue;
      // The site's own rule: whole words, any case (web/scripts/check-copy.mjs).
      if (new RegExp(`(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`, 'iu').test(text)) {
        hit('appwords.banned', where.path, where.line, `"${text}" uses the banned word "${label}"`);
      }
    }
    if (EXCLAMATION.test(text)) hit('appwords.style', where.path, where.line, `"${text}" has an exclamation mark`);
    if (EM_DASH.test(text)) hit('appwords.style', where.path, where.line, `"${text}" has an em dash`);
    if (EMOJI.test(text)) hit('appwords.style', where.path, where.line, `"${text}" has an emoji`);
  }
}

/**
 * Whether AppWords.swift holds the month table exactly as M1 4.2a writes it, and "May" only
 * there: one line `static let months: [ShownText] = [`, then the 12 lines
 * `ShownText("<name>"),` in calendar order, then `]`; the literal "May" once in the file, on
 * the table's fifth name; and one list line of the words May, whose who-or-where ends with
 * AppWords.months[4].
 */
function monthTableHolds(swift, typed, listed) {
  const lines = readSwift(swift).uncommented.split('\n').map((line) => line.trim());
  const starts = [];
  lines.forEach((line, index) => {
    if (line === 'static let months: [ShownText] = [') starts.push(index);
  });
  if (starts.length !== 1) return false;
  const first = starts[0];
  for (let k = 0; k < MONTHS.length; k += 1) {
    if (lines[first + 1 + k] !== `ShownText("${MONTHS[k]}"),`) return false;
  }
  if (lines[first + 1 + MONTHS.length] !== ']') return false;
  const mays = typed.filter((literal) => literal.value === 'May');
  // Lines are counted from 1; the fifth name stands five lines after the table's first line.
  if (mays.length !== 1 || mays[0].line !== first + 1 + 5) return false;
  const marked = listed.filter((entry) => entry.words === 'May');
  return marked.length === 1 && marked[0].who.endsWith('AppWords.months[4]');
}

/**
 * (d) Every golden family is named by a test, and every family a test names exists. A
 * test names its family as GoldenFile.family("<name>"). A static check: test order
 * differs between Linux and macOS, so this cannot be checked while the tests run.
 */
function checkFamilies(files, hit) {
  const families = new Set();
  for (const path of files.keys()) {
    if (path.startsWith(GOLDEN) && path.endsWith('.json')) families.add(path.slice(GOLDEN.length, -'.json'.length));
  }
  /** @type {Map<string, { path: string, line: number }>} */
  const named = new Map();
  for (const [path, text] of files) {
    if (!path.startsWith(TEST_FILES) || !path.endsWith('.swift') || typeof text !== 'string') continue;
    const source = readSwift(text).uncommented;
    for (const found of matches(source, /GoldenFile\s*\.\s*family\s*\(\s*"([^"\\\n]*)"\s*\)/)) {
      if (!named.has(found.match[1])) named.set(found.match[1], { path, line: found.line });
    }
  }
  for (const family of [...families].sort()) {
    if (!named.has(family)) hit('families.unnamed', `${GOLDEN}${family}.json`, 0, `no test names the golden family '${family}'`);
  }
  for (const [family, where] of named) {
    if (!families.has(family)) hit('families.missing', where.path, where.line, `a test names the golden family '${family}', and there is no such file`);
  }
}

// The self-test ----------------------------------------------------------------------------

const VIEW = 'ios/SnowlightKit/Sources/SnowlightKit/Shell/Sample.swift';
const TOUR = 'ios/SnowlightKit/Sources/SnowlightKit/Tour/Sample.swift';
/** (b) The tour's measure as it may read the footprint: its one task_info read, through raw memory. */
const TOUR_MEASURE_CALL = 'withUnsafeMutablePointer(to: &info) { pointer in\n            pointer.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { words in\n                task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), words, &count)\n            }\n        }';
const TOUR_MEASURE_CLEAN = `#if DEBUG\nimport Darwin\nenum TourMeasure {\n    static func footprint() -> Int64? {\n        var info = task_vm_info_data_t()\n        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)\n        let result: kern_return_t = ${TOUR_MEASURE_CALL}\n        return result == KERN_SUCCESS ? Int64(info.phys_footprint) : nil\n    }\n}\n#endif\n`;
/** (g) A tour file and a kit Map/ file of the self-test, and the kit's manifest. */
const MAP_TOUR = 'ios/SnowlightKit/Sources/SnowlightKit/Tour/SampleMap.swift';
const MAP_FILE = 'ios/SnowlightKit/Sources/SnowlightKit/Map/Sample.swift';
const ROOT_VIEW = 'ios/SnowlightKit/Sources/SnowlightKit/Shell/RootView.swift';
/** The clean root view: the map's host as the tour makes it, and the one live school, shown a school in its one form. */
const ROOT_VIEW_CLEAN = 'import SwiftUI\nstruct RootView: View {\n    init() {\n        let reader = SiteFetcher()\n        _live = StateObject(wrappedValue: LiveSchool(site: reader))\n    }\n    private var readsCountry: Bool {\n        seesCountry || (schools.chosen.hasNone && (opensLink || !showsPick))\n    }\n    private static var readsLive: Bool {\n        #if DEBUG\n        return TourPlan.ofThisLaunch == nil\n        #else\n        return true\n        #endif\n    }\n    var body: some View {\n        ZStack {\n            #if DEBUG\n            MapHost(sources: Tour.mapSources)\n            #else\n            Color.clear\n            #endif\n        }\n        .onChange(of: schools.chosen, initial: true) {\n            live.show(RootView.readsLive ? schools.chosen.home : nil)\n            live.country(RootView.readsLive && readsCountry, page: opensPage)\n            if RootView.readsLive, schools.chosen.home != nil || readsCountry {\n                maps.start(site: site, school: live)\n            }\n        }\n        .onChange(of: scenePhase, initial: true) {\n            live.front(scenePhase == ScenePhase.active)\n        }\n    }\n}\n';
const KIT_MANIFEST = `// swift-tools-version: 6.0\nimport PackageDescription\nlet package = Package(\n    name: "SnowlightKit",\n    dependencies: [\n        .package(path: "../SnowlightCore"),\n        // .package(url: "https://example.com/other", exact: "1.0.0"),\n        ${MAP_PACKAGE_LINE}\n    ]\n)\n`;
const CORE_FILE = 'ios/SnowlightCore/Sources/SnowlightCore/Days/Sample.swift';
const SCREEN_FILE = 'ios/SnowlightCore/Sources/SnowlightCore/Screens/Sample.swift';
const TEST_FILE = 'ios/SnowlightCore/Tests/SnowlightCoreTests/SampleTests.swift';
const UI_TEST_FILE = 'ios/UITests/Sample.swift';
const CORE_STATE = 'ios/SnowlightCore/Sources/SnowlightCore/State/Sample.swift';
const SEARCH_VIEW = 'ios/SnowlightKit/Sources/SnowlightKit/Shell/SampleSearch.swift';
const LAYOUT_VIEW = 'ios/SnowlightKit/Sources/SnowlightKit/Layout/Sample.swift';
const WORKFLOW = '.github/workflows/ios-sample.yml';
const PROJECT = 'ios/project.yml';
const GLYPH = 'ios/SnowlightKit/Sources/SnowlightKit/Glyphs.xcassets/glyph.sample.imageset/sample.svg';
/** A glyph's file, as glyphs-r3.mjs writes them: one path filled #000 inside the draft's viewBox. */
const glyph = (inside) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${inside}</svg>\n`;
const FLAT_PATH = '<path fill="#000" fill-rule="evenodd" d="M3 7.2L8 3.6L8 17.9Z"/>';
/** Ten characters shaped like a team value, made here so that none is ever written down. */
const TEAM_SHAPE = 'X'.repeat(10);
/**
 * (a) The shapes of the values checkPrivate refuses, made here so that none is ever written
 * down: a team value with digits, an iPhone's UDID, an older one, a CoreDevice identifier,
 * an Apple ID and a phone's own name.
 */
const TEAM_LIKE = 'A1'.repeat(5);
const UDID_LIKE = `${'0'.repeat(4)}${'8'.repeat(4)}-${'0A'.repeat(8)}`;
const OLD_UDID_LIKE = 'ab'.repeat(20);
const UUID_LIKE = ['A'.repeat(8), 'B'.repeat(4), 'C'.repeat(4), 'D'.repeat(4), 'E'.repeat(12)].join('-');
const EMAIL_LIKE = ['someone', 'icloud.com'].join('@');
const NAME_LIKE = ['Sample', 's iPhone'].join('\u2019');
/** A team of letters only; a person's name, as a signing identity or a free team carries it; words a team setting may not be given. */
const TEAM_LETTERS = 'AB'.repeat(5);
const PERSON_LIKE = ['Sample', 'Person'].join(' ');
const OWNER_WORD = 'owner';
const TEAM_WORD = 'team1';
/** The phone builds' separate identifier, with ten hex characters of a team's digest. */
const PHONE_APP_ID_LIKE = ['com.snowlightmap.phone', '0a'.repeat(5)].join('.');
/** A clean ios/.gitignore, which each of its samples changes in one way. */
const IGNORE_CLEAN = 'Snowlight.xcodeproj/\nSnowlightWithWidget.xcodeproj/\nout/\nLocal.xcconfig*\n';
/** M6's files of the self-test: the app's settings file, the phone script, the owner's guide. */
const APP_CONFIG = 'ios/App.xcconfig';
const PHONE_SCRIPT = 'ios/tools/phone.sh';
const GUIDE = 'ios/ON-YOUR-IPHONE.md';
const EXPORT_OPTIONS = 'ios/tools/ExportOptions.plist';
const PHONE_WORKFLOW = '.github/workflows/ios-sample-phone.yml';
/** The App Store's workflow, clean: its locked parts and what stands between them. */
const STORE_CLEAN = [
  'name: iOS store',
  STORE_BLOCKS[0][1],
  'permissions:',
  '  contents: read',
  STORE_BLOCKS[1][1],
  'jobs:',
  STORE_BLOCKS[2][1],
  STORE_BLOCKS[3][1],
  '    runs-on: macos-26',
  '    steps:',
  '      - uses: actions/checkout@v7',
  '      - run: bash ios/tools/store.sh archive',
  STORE_BLOCKS[4][1],
  STORE_BLOCKS[5][1],
  '',
].flat().join('\n');

const view = (body) => `import SwiftUI\nstruct Sample: View {\n    var body: some View {\n        ${body}\n    }\n}\n`;
const core = (body) => `import Foundation\nfunc sample() {\n    ${body}\n}\n`;
const judgeStops = (body = '_ = 1') => `import Foundation\nimport Testing\n@testable import SnowlightCore\n\n${JUDGE_PLATFORM}\nstruct SampleStops {\n    @Test func testStops() async {\n        let ends: ExitTest.Condition = judgeReadsNumbersWithApplesStrtod ? .signal(SIGABRT) : .success\n        await #expect(processExitsWith: ends) { _ = JSONValue.read(Data()) }\n        ${body}\n    }\n}\n`;
const test = (body) => `import XCTest\n@testable import SnowlightCore\n\nfinal class SampleTests: XCTestCase {\n    func testIt() throws {\n        _ = try GoldenFile.family("sample")\n        ${body}\n    }\n}\n`;
/** A UI test as ios/UITests writes one: it starts the app and reads its own bundle. */
const uiTest = (body) => `import XCTest\n\nfinal class Sample: XCTestCase {\n    @MainActor\n    func testIt() throws {\n        let app = XCUIApplication()\n        app.launchArguments = ["-tour.screen", "myschool"]\n        app.launch()\n        ${body}\n    }\n}\n`;
/** A Swift test step as the workflows write it: its own zone, stated twice, not UTC. */
const zonedTests = (tz = 'America/St_Johns', expected = tz) =>
  `      - name: Core tests\n        env:\n          TZ: ${tz}\n          SNOWLIGHT_EXPECT_ZONE: ${expected}\n        run: swift test --package-path ios/SnowlightCore`;
const workflow = (changes = {}) =>
  [
    'name: sample',
    'on: push',
    changes.permissions ?? 'permissions:\n  contents: read',
    'jobs:',
    '  one:',
    `    runs-on: ${changes.runner ?? 'macos-26'}`,
    '    steps:',
    `      - uses: ${changes.uses ?? 'actions/checkout@v7'}`,
    `      - run: ${changes.run ?? 'echo ok'}`,
    changes.tests ?? zonedTests(),
    '',
  ].join('\n');
const appWords = (...words) => `enum AppWords {\n${words.map((word, index) => `    static let w${index} = ShownText("${word}")`).join('\n')}\n}\n`;
const appList = (...words) => `# the list\n${words.map((word) => `approved\towner\t${word}`).join('\n')}\n`;
/** The month table as AppWords.swift writes it (M1 4.2a), with its names in the order given. */
const monthTable = (names) => `    static let months: [ShownText] = [\n${names.map((name) => `        ShownText("${name}"),`).join('\n')}\n    ]\n`;
/** The three app words with a space at either end, which the list writes quoted. */
const SEPARATORS = [', ', ' ', ' \u00B7 '];
/** The clean AppWords.swift: the month table, the three separators, two tab names and any more. */
const tableWords = (names, ...more) =>
  `enum AppWords {\n${monthTable(names)}${[...SEPARATORS, 'My School', 'Call it', ...more].map((word, index) => `    static let w${index} = ShownText("${word}")`).join('\n')}\n}\n`;
/** Its list: the 12 marked month lines, the separators quoted, the two tab names and any more. */
const tableList = (names, ...more) =>
  `# the list\n${[
    ...names.map((name, index) => `approved\towner, the month table: AppWords.months[${index}]\t${name}`),
    ...SEPARATORS.map((word) => `approved\towner\t${JSON.stringify(word)}`),
    ...['My School', 'Call it', ...more].map((word) => `approved\towner\t${word}`),
  ].join('\n')}\n`;
/** The months with April and May swapped. */
const SWAPPED = [...MONTHS.slice(0, 3), 'May', 'April', ...MONTHS.slice(5)];

/**
 * (c) Route step 3: the kit's Net/ folder as it may be written, and the site's files that say
 * where the site reads the live files, for the clean tree and the samples.
 */
const DEVICE_CLOCK_CLEAN = 'import Foundation\nenum DeviceClock {\n    static func wall() -> Int64 {\n        Int64((Date().timeIntervalSince1970 * 1000).rounded(.down))\n    }\n    static func forward() -> Int64 {\n        Int64((ProcessInfo.processInfo.systemUptime * 1000).rounded(.down))\n    }\n    static func zone() -> Data {\n        Data(TimeZone.autoupdatingCurrent.identifier.utf8)\n    }\n}\n';
const LIVE_FETCHER_CLEAN = [
  'import Foundation',
  'import SnowlightCore',
  'actor LiveFetcher {',
  '    struct Tag: Equatable, Sendable {',
  '        fileprivate let value: String',
  '        fileprivate init(value: String) {',
  '            self.value = value',
  '        }',
  '        init?(copy: KeptBrought) {',
  '            guard let kept = copy.tag, let text = String(data: kept, encoding: .utf8) else {',
  '                return nil',
  '            }',
  '            value = text',
  '        }',
  '    }',
  '    static func copy(of body: Data, tag: Tag?, from request: LiveRequest, by run: RootedRun, at now: LiveMoment) -> KeptCopy? {',
  '        run.copy(of: body, tag: tag.map { Data($0.value.utf8) }, from: request, at: now)',
  '    }',
  '    enum Answer: Equatable, Sendable {',
  '        case file(Data, Tag?)',
  '        case failed',
  '    }',
  '    enum Part: Equatable, Sendable {',
  '        case begun(LiveHead)',
  '        case ended(Answer)',
  '    }',
  '    private let session: URLSession',
  '    private let listener: Listener',
  '    init() {',
  '        let configuration = URLSessionConfiguration.ephemeral',
  '        configuration.urlCache = nil',
  '        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData',
  '        configuration.httpCookieStorage = nil',
  '        configuration.httpCookieAcceptPolicy = .never',
  '        configuration.httpShouldSetCookies = false',
  '        configuration.urlCredentialStorage = nil',
  '        let listener = Listener()',
  '        session = URLSession(configuration: configuration, delegate: listener, delegateQueue: nil)',
  '        self.listener = listener',
  '    }',
  '    func read(_ file: LiveAddress, within seconds: Double, tag held: Tag?) -> AsyncStream<Part> {',
  '        let address = file.address',
  '        var request = URLRequest(url: address, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: seconds)',
  '        request.httpShouldHandleCookies = false',
  '        request.setValue("Snowlight", forHTTPHeaderField: "User-Agent")',
  '        request.setValue("en", forHTTPHeaderField: "Accept-Language")',
  '        if let tag = held {',
  '            request.setValue(tag.value, forHTTPHeaderField: "If-None-Match")',
  '        }',
  '        let asked = request',
  '        let reading: URLSessionDataTask = session.dataTask(with: asked)',
  '        let listener: Listener = self.listener',
  '        return AsyncStream<Part> { parts in',
  '            listener.listen(to: reading.taskIdentifier, parts)',
  '            reading.resume()',
  '        }',
  '    }',
  '}',
  'private final class Listener: NSObject, URLSessionDataDelegate, @unchecked Sendable {',
  '    private struct Reading {',
  '        let parts: AsyncStream<LiveFetcher.Part>.Continuation',
  '        var status: Int = 0',
  '        var tag: LiveFetcher.Tag?',
  '        var body = Data()',
  '    }',
  '    private let lock = NSLock()',
  '    private var readings: [Int: Reading] = [:]',
  '    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping @Sendable (URLSession.ResponseDisposition) -> Void) {',
  '        if let answer = response as? HTTPURLResponse {',
  '            let tag = answer.value(forHTTPHeaderField: "ETag").map { LiveFetcher.Tag(value: $0) }',
  '            begun(dataTask.taskIdentifier, status: answer.statusCode, tag: tag)',
  '        }',
  '        completionHandler(.allow)',
  '    }',
  '    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {',
  '        readings[dataTask.taskIdentifier]?.body.append(data)',
  '    }',
  '    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {',
  '        guard let reading = readings.removeValue(forKey: task.taskIdentifier) else {',
  '            return',
  '        }',
  '        reading.parts.yield(LiveFetcher.Part.ended(Listener.answer(reading)))',
  '    }',
  '    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {',
  '        completionHandler(nil)',
  '    }',
  '    private func begun(_ number: Int, status: Int, tag: LiveFetcher.Tag?) {',
  '        readings[number]?.tag = tag',
  '    }',
  '    private static func answer(_ reading: Reading) -> LiveFetcher.Answer {',
  '        reading.status == 200 ? LiveFetcher.Answer.file(reading.body, reading.tag) : LiveFetcher.Answer.failed',
  '    }',
  '}',
  '',
].join('\n');
/** The clean file that makes a school's link and its call (rule core.link). */
const SCHOOL_LINK_CLEAN = [
  'import Foundation',
  `private let schoolPage = "${SCHOOL_PAGE}"`,
  `private let schoolCall = "${SCHOOL_CALL}"`,
  'struct SchoolLink: Equatable, Sendable {',
  '    let text: String',
  '    init?(school id: String) {',
  '        guard isSchoolId(id) else {',
  '            return nil',
  '        }',
  '        text = schoolPage + id',
  '    }',
  '}',
  'public struct SchoolCall: Equatable, Hashable, Sendable {',
  '    public let address: URL',
  '    init?(phone digits: String) {',
  '        guard isTenDigits(digits), let address = URL(string: schoolCall + digits) else {',
  '            return nil',
  '        }',
  '        self.address = address',
  '    }',
  '}',
  'func isTenDigits(_ text: String) -> Bool {',
  '    let units = Array(text.utf16)',
  '    return units.count == 10 && units.allSatisfy { $0 >= 0x30 && $0 <= 0x39 }',
  '}',
  '',
].join('\n');
/** The clean file that makes the live files' addresses. */
const LIVE_ADDRESS_CLEAN = [
  'import Foundation',
  `private let firstLiveRoot = "${LIVE_ROOT}"`,
  `private let secondLiveRoot = "${LIVE_SECOND_ROOT}"`,
  'struct LiveRoot: Equatable, Sendable {',
  '    let text: String',
  '    private init(written text: String) {',
  '        self.text = text',
  '    }',
  '    init?(served text: String?) {',
  '        guard let root = text, isLiveRoot(Array(root.utf8)) else {',
  '            return nil',
  '        }',
  '        self.text = root',
  '    }',
  '    static let first = LiveRoot(written: firstLiveRoot)',
  '    static let second = LiveRoot(written: secondLiveRoot)',
  '}',
  'struct LiveRootPair: Equatable, Sendable {',
  '    let first: LiveRoot',
  '    let second: LiveRoot?',
  '    init?(root: String?, fallback: String?) {',
  '        guard let first = LiveRoot(served: root) else {',
  '            return nil',
  '        }',
  '        self.first = first',
  '        second = LiveRoot(served: fallback)',
  '    }',
  '}',
  'public struct LiveDay: Equatable, Hashable, Sendable {',
  '    let text: String',
  '    init?(_ day: String) {',
  '        guard let start = siteDayStart(day), isoDay(start) == day else {',
  '            return nil',
  '        }',
  '        text = day',
  '    }',
  '}',
  'public struct LivePart: Equatable, Hashable, Sendable {',
  '    let number: Int',
  `    static let count = ${LIVE_PARTS}`,
  '    init?(number: Int) {',
  '        guard number >= 0, number < LivePart.count else {',
  '            return nil',
  '        }',
  '        self.number = number',
  '    }',
  '    init?(of school: HomeSchool) {',
  '        self.init(number: whole % LivePart.count)',
  '    }',
  '    func holds(_ file: PredictionsFile) -> Bool {',
  '        return fields?["part"] == JSONValue.number(Double(number)) && fields?["parts"] == JSONValue.number(Double(LivePart.count))',
  '    }',
  '}',
  'public struct LiveAddress: Equatable, Hashable, Sendable {',
  '    public let address: URL',
  '    init?(_ file: LiveFile, at root: LiveRoot) {',
  '        let path = livePath(file)',
  '        guard let address = URL(string: root.text + path) else {',
  '            return nil',
  '        }',
  '        self.address = address',
  '    }',
  '}',
  'private func livePath(_ file: LiveFile) -> String {',
  '    switch file {',
  '    case .closings:',
  '        return "live/closings.json"',
  '    case .predictions:',
  '        return "predictions/latest.json"',
  '    case .season:',
  '        return "live/season.json"',
  '    case .opens:',
  '        return "live/opens.json"',
  '    case .weatherNow:',
  '        return "weather/now.json"',
  '    case .busHour:',
  '        return "weather/bus-hour.json"',
  '    case .habits(let part):',
  '        return "predictions/habits/" + String(part.number) + ".json"',
  '    case .standing(let stamp):',
  '        return "predictions/standing/" + stamp.text + ".json"',
  '    case .day(let day):',
  '        return "live/days/" + day.text + ".json"',
  '    case .part(let part):',
  '        return "predictions/parts/" + String(part.number) + ".json"',
  '    }',
  '}',
  'func isLiveRoot(_ text: [UInt8]) -> Bool {',
  '    text.starts(with: Array("https://".utf8))',
  '}',
  '',
].join('\n');
/** The clean site fetcher, line for line in the live fetcher's own forms, so the same changes break it. */
const SITE_FETCHER_CLEAN = [
  'import Foundation',
  'import SnowlightCore',
  'actor SiteFetcher {',
  '    private let session: URLSession',
  '    init() {',
  '        let configuration = URLSessionConfiguration.ephemeral',
  '        configuration.urlCache = nil',
  '        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData',
  '        configuration.httpCookieStorage = nil',
  '        configuration.httpCookieAcceptPolicy = .never',
  '        configuration.httpShouldSetCookies = false',
  '        configuration.urlCredentialStorage = nil',
  '        session = URLSession(configuration: configuration, delegate: NoRedirect(), delegateQueue: nil)',
  '    }',
  '    func read(_ file: SiteFileName, within seconds: Double = 60) async -> Data? {',
  '        let address = file.address',
  '        var request = URLRequest(url: address, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: seconds)',
  '        request.httpShouldHandleCookies = false',
  '        request.setValue("Snowlight", forHTTPHeaderField: "User-Agent")',
  '        request.setValue("en", forHTTPHeaderField: "Accept-Language")',
  '        let asked = request',
  '        let session = self.session',
  '        guard let reply = try? await session.data(for: asked), let answer = reply.1 as? HTTPURLResponse, answer.statusCode == 200 else {',
  '            return nil',
  '        }',
  '        return reply.0',
  '    }',
  '}',
  'private final class NoRedirect: NSObject, URLSessionTaskDelegate {',
  '    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {',
  '        completionHandler(nil)',
  '    }',
  '}',
  '',
].join('\n');
const PHONE_ONLINE_CLEAN = 'import Foundation\nimport Network\nenum PhoneOnline {\n    struct Word: Sendable {\n        let isOnline: Bool\n        let isSaving: Bool\n    }\n    static func changes() -> AsyncStream<Word> {\n        AsyncStream<Word> { continuation in\n            let monitor = NWPathMonitor()\n            monitor.pathUpdateHandler = { path in\n                continuation.yield(Word(isOnline: path.status != .unsatisfied, isSaving: path.isConstrained))\n            }\n            continuation.onTermination = { _ in\n                monitor.cancel()\n            }\n            monitor.start(queue: DispatchQueue.main)\n        }\n    }\n}\n';
const KEPT_FILES_CLEAN = [
  'import Foundation',
  'import SnowlightCore',
  '@MainActor',
  'final class KeptFiles {',
  '    func write(_ copy: KeptCopy) {',
  '        next { KeptFiles.put(copy) }',
  '    }',
  '    private nonisolated static func folder(_ place: Place) -> URL? {',
  '        if place == Place.shared {',
  '            return SharedPlace.folder().map { KeptItem.folder(in: $0) }',
  '        }',
  '        let supports: [URL] = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)',
  '        return supports.first.map { KeptItem.folder(in: $0) }',
  '    }',
  '    private nonisolated static func taken(_ item: KeptItem) -> KeptBrought? {',
  '        guard let folder = KeptFiles.folder(place), let data = try? Data(contentsOf: item.file(in: folder)) else {',
  '            return nil',
  '        }',
  '        return KeptCopy.open(data, as: item)?.decode()',
  '    }',
  '    private nonisolated static func put(_ copy: KeptCopy) {',
  '        guard var folder = KeptFiles.folder(place) else {',
  '            return',
  '        }',
  '        do {',
  '            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)',
  '            var values = URLResourceValues()',
  '            values.isExcludedFromBackup = true',
  '            try folder.setResourceValues(values)',
  '            try copy.sealed().write(to: copy.item.file(in: folder), options: .atomic)',
  '        } catch {',
  '            KeptFiles.drop([copy.item])',
  '        }',
  '    }',
  '    private nonisolated static func drop(_ items: [KeptItem]) {',
  '        for item in items {',
  '            try? FileManager.default.removeItem(at: item.file(in: folder))',
  '        }',
  '    }',
  '    private nonisolated static func onPhone() -> [KeptItem] {',
  '        guard let folder = KeptFiles.folder(place),',
  '              let files = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) else {',
  '            return []',
  '        }',
  '        var items: [KeptItem] = []',
  '        for file in files {',
  '            guard let item = KeptItem(file: file) else {',
  '                try? FileManager.default.removeItem(at: file)',
  '                continue',
  '            }',
  '            items.append(item)',
  '        }',
  '        return items',
  '    }',
  '}',
  '',
].join('\n');
const LIVE_SCHOOL_CLEAN = 'import Combine\nimport Foundation\nimport SnowlightCore\n@MainActor\nfinal class LiveSchool: ObservableObject {\n    private let site: SiteFetcher\n    private let live = LiveFetcher()\n    private let phone: KeptFiles\n    private var tags: [LiveFile: LiveFetcher.Tag] = [:]\n    init(site: SiteFetcher, for reader: LiveReader = LiveReader.app) {\n        self.site = site\n        phone = KeptFiles(in: reader == LiveReader.widget ? KeptFiles.Place.shared : KeptFiles.Place.own)\n    }\n    func watch() async {\n        for await word in PhoneOnline.changes() {\n            front(word.isOnline)\n        }\n    }\n}\n';
const SITE_FILES_CLEAN = 'import Foundation\nprivate let siteDataFolder = "https://snowlightmap.com/data/"\npublic struct SiteFileName: Equatable {\n    public let address: URL\n    fileprivate init?(path: String) {\n        guard let address = URL(string: siteDataFolder + path) else {\n            return nil\n        }\n        self.address = address\n    }\n}\n';
const PREVIEW_CLEAN = "      - working-directory: web\n        env:\n          VITE_SNOWLIGHT_LIVE_ROOT: ${{ vars.SNOWLIGHT_LIVE_ROOT || 'https://viaate.github.io/snowlight-live/v1/' }}\n          VITE_SNOWLIGHT_LIVE_FALLBACK: ${{ vars.SNOWLIGHT_LIVE_FALLBACK || ((vars.SNOWLIGHT_LIVE_ROOT == '' || vars.SNOWLIGHT_LIVE_ROOT == 'https://viaate.github.io/snowlight-live/v1/') && 'https://status.snowlightmap.com/api/live/v1/' || '') }}\n";
const FILES_TS_CLEAN = 'const LIVE_PATHS: ReadonlySet<string> = new Set([\n  LIVE_CLOSINGS_PATH,\n  PUBLISHED_PATHS.predictions,\n  PUBLISHED_PATHS.liveSeason,\n]);\n';
const PROXY_CLEAN = String.raw`export const LIVE_PATHS =
  /^(?:live\/closings\.json|predictions\/latest\.json|predictions\/habits\/(?:\d|[1-9]\d|1[01]\d|12[0-6])\.json|predictions\/standing\/[0-9a-f]{12}\.json|live\/season\.json|live\/opens\.json|weather\/(?:now|bus-hour)\.json|live\/days\/\d{4}-\d{2}-\d{2}\.json|flights\/latest\.json)$/;
`;
const CONFIG_TS_CLEAN = "export const LIVE_CLOSINGS_PATH = 'live/closings.json';\n";
const GENERATED_CLEAN = "export const PUBLISHED_PATHS = {\n  closings: 'live/closings.json',\n  covered: 'live/covered.json',\n  liveDay: 'live/days/{id}.json',\n  liveSeason: 'live/season.json',\n  predictions: 'predictions/latest.json',\n  habits: 'predictions/habits/{id}.json',\n  standing: 'predictions/standing/{id}.json',\n} as const;\n";

const PROJECT_CLEAN = `settings:\n  # CODE_SIGN_IDENTITY: Apple Development\n  CODE_SIGN_IDENTITY: "-"\n  DEVELOPMENT_TEAM: $(SNOWLIGHT_TEAM)\n  ${LOCATION_SENTENCE}\n  ${PHOTO_SENTENCE}\n  ${ORIENTATION_LINE}\n  ${APP_PLIST_LINE}\n`;
/** Shell/Shown.swift, with the one share sheet and the one notice's words. */
const SHARE_CARD_SHEET = 'UIActivityViewController(activityItems: [SharedCard(share: share, post: post, story: story), share.text.drawnString], applicationActivities: nil)';
const SHOWN_CLEAN = 'import SwiftUI\nimport UserNotifications\nextension ShownText {\n    var text: Text { Text(verbatim: drawnString) }\n}\nstruct ShareSchool: View {\n    let share: SchoolShare\n    let label: Image\n    var body: some View {\n        ShareLink(item: share.text.drawnString, subject: share.title?.text) {\n            label\n        }\n    }\n}\nfunc open(_ share: SchoolShare, post: UIImage, story: UIImage) -> UIViewController {\n    ' + SHARE_CARD_SHEET + '\n}\nprivate final class SharedCard: NSObject, UIActivityItemSource {\n    func activityViewControllerPlaceholderItem(_ sheet: UIActivityViewController) -> Any {\n        post\n    }\n}\nfunc giveNoticeWords(to content: UNMutableNotificationContent, from text: ShownText) {\n    content.body = text.drawnString\n}\nextension ShownText {\n' + nightForms(SHOWN) + '}\n';
/** The clean files of the widgets' project. */
/** (j) The live card's files: the least that holds each form once. */
const CARD_LINK_CLEAN = [
  'import Foundation',
  `private let cardMark = "${CARD_MARK}"`,
  `private let appPage = "${CARD_IN_APP}"`,
  'public struct CardLink: Equatable, Hashable, Sendable {',
  '    public let school: HomeSchool',
  '    let day: String',
  '    public let address: URL',
  '    public var inApp: URL? {',
  '        return CardLink.page(of: school)',
  '    }',
  '    public static func page(of school: HomeSchool) -> URL? {',
  '        return URL(string: appPage + school.id)',
  '    }',
  '    public static func school(opened address: URL) -> HomeSchool? {',
  '        let text = address.absoluteString',
  '        guard text.hasPrefix(appPage), let id = parseSchoolId(String(text.dropFirst(appPage.count))), appPage + id == text else {',
  '            return nil',
  '        }',
  '        return HomeSchool(id: id)',
  '    }',
  '    init?(school: HomeSchool, day: String) {',
  '        guard let link = SchoolLink(school: school.id), (try? parseLocalDate(day)) != nil, let address = URL(string: link.text + cardMark + day) else {',
  '            return nil',
  '        }',
  '        self.school = school',
  '        self.day = day',
  '        self.address = address',
  '    }',
  '    public init?(message address: URL) {',
  '        self.init(sent: address.absoluteString)',
  '    }',
  '    init?(sent text: String) {',
  '        guard let mark = text.range(of: cardMark), let start = text[..<mark.lowerBound].lastIndex(of: "=") else {',
  '            return nil',
  '        }',
  '        let id = String(text[text.index(after: start)..<mark.lowerBound])',
  '        guard let link = CardLink(school: HomeSchool(id: id), day: String(text[mark.upperBound...])), link.address.absoluteString == text else {',
  '            return nil',
  '        }',
  '        self = link',
  '    }',
  '}',
  '',
].join('\n');
const CARD_CLEAN = new Map([
  [CARD_READS, 'import SnowlightCore\n\n@MainActor\nfinal class CardReads {\n    private init(_ school: HomeSchool) {\n        let site: SiteFetcher = CardReads.site ?? SiteFetcher()\n        CardReads.site = site\n        live = LiveSchool(site: site, for: LiveReader.card)\n    }\n    static func start(_ school: HomeSchool) {\n        let held: CardReads? = shared[school]\n        let reads: CardReads = held ?? CardReads(school)\n        shared[school] = reads\n        if held == nil {\n            reads.live.saved(Array(shared.keys))\n            reads.live.show(school)\n            reads.live.front(true)\n        }\n    }\n    static func stop(_ reads: CardReads) {\n        if reads.cards.isEmpty {\n            shared[reads.school] = nil\n            reads.end()\n        }\n    }\n    private func end() {\n        live.stepped = nil\n        live.front(false)\n        live.show(nil)\n    }\n}\n'],
  [CARD_STORE, 'import SnowlightCore\n\n@MainActor\nfinal class CardStore {\n    init(address: URL?) {\n        link = address.flatMap { CardLink(message: $0) }\n        memory = CardMemory.kept(of: link, in: UserDefaults.standard)\n    }\n    private func look() {\n        said.keep(of: link, in: UserDefaults.standard)\n    }\n}\n'],
  [CARD_CONTROLLER, 'import Messages\nimport SnowlightCore\n\nfinal class CardViewController: MSMessagesAppViewController {\n    private var address: URL?\n    override func viewDidLoad() {\n        super.viewDidLoad()\n        setUp()\n        sayFirst()\n    }\n    override func viewWillLayoutSubviews() {\n        super.viewWillLayoutSubviews()\n        sayFirst()\n    }\n    private func sayFirst() {\n        loadViewIfNeeded()\n        let isBubble: Bool = presentationStyle == .transcript\n        guard !hasDrawn, isBubble != isOfBubble else {\n            return\n        }\n        isOfBubble = isBubble\n        guard isBubble else {\n            show(UIHostingController(rootView: HowToText()))\n            return\n        }\n        show(UIHostingController(rootView: CardInBubble(card: LiveCard.untold) {}))\n    }\n    private func draw(_ conversation: MSConversation) {\n        let message: URL? = conversation.selectedMessage?.url\n        address = message\n    }\n    private func open() {\n        guard let address, let page = CardLink(message: address)?.inApp else {\n            return\n        }\n        extensionContext?.open(page)\n    }\n    private func answer(_ bubble: CardViewController, _ conversation: MSConversation) {\n        CardViewController.asking = nil\n        if let asked = CardViewController.asked, Duration.milliseconds(DeviceClock.forward() - asked) < CardViewController.answers {\n            bubble.draw(conversation)\n        }\n    }\n}\n'],
  [LIVE_CARD_VIEW, 'import SnowlightCore\nimport SwiftUI\n\nstruct LiveCardView: View {\n    var body: some View {\n        Color.clear\n            .onAppear {\n                if drawn == nil {\n                    drawn = first\n                }\n            }\n            .onDisappear {\n                moving?.cancel()\n                moving = nil\n                drawn = nil\n            }\n    }\n}\n'],
  [CARD_PICTURES, 'import Foundation\n\nextension Bundle {\n    static var module: Bundle {\n        Bundle.main\n    }\n}\n'],
]);
const CARD_PLIST_CLEAN = '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n\t<key>NSExtension</key>\n\t<dict>\n\t\t<key>NSExtensionPointIdentifier</key>\n\t\t<string>com.apple.message-payload-provider</string>\n\t\t<key>NSExtensionPrincipalClass</key>\n\t\t<string>CardViewController</string>\n\t</dict>\n</dict>\n</plist>\n';
const CARD_OPENS_CLEAN = '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n\t<key>CFBundleURLTypes</key>\n\t<array>\n\t\t<dict>\n\t\t\t<key>CFBundleTypeRole</key>\n\t\t\t<string>Viewer</string>\n\t\t\t<key>CFBundleURLName</key>\n\t\t\t<string>school</string>\n\t\t\t<key>CFBundleURLSchemes</key>\n\t\t\t<array>\n\t\t\t\t<string>snowlight</string>\n\t\t\t</array>\n\t\t</dict>\n\t</array>\n\t<key>SnowlightGroup</key>\n\t<string>group.$(SNOWLIGHT_APP_ID)</string>\n\t<key>CADisableMinimumFrameDurationOnPhone</key>\n\t<true/>\n</dict>\n</plist>\n';
const APP_PLIST_CLEAN = '<plist version="1.0">\n<dict>\n\t<key>CADisableMinimumFrameDurationOnPhone</key>\n\t<true/>\n</dict>\n</plist>\n';
const THIS_APP_CLEAN = `import Foundation\n\nenum ThisApp {\n    static let hasCard: Bool = {\n        guard let parts = Bundle.main.builtInPlugInsURL else {\n            return false\n        }\n        return (try? parts.appending(component: "${CARD_BUNDLE}").checkResourceIsReachable()) == true\n    }()\n    static let hasAlerts: Bool = Bundle.main.object(forInfoDictionaryKey: "${STORM_SETTING}") as? Bool == true\n}\n`;
/** (k) The clean files of what is sent and kept: their imports, and their pieces one after another. */
const SENT_CLEAN = new Map([
  [SERVER_FETCHER, ['import Foundation\nimport SnowlightCore\n']], [PHONE_KEYS, ['import Foundation\nimport Security\nimport SnowlightCore\n']],
  [AGE_SHEET, ['import DeclaredAgeRange\nimport SnowlightCore\nimport SwiftUI\n']], [SERVER_ADDRESS, ['import Foundation\n']], [JOIN_LINK, ['import Foundation\n']], [INVITE_LINK, ['import Foundation\n']],
  [AGE_SHEET, ['import DeclaredAgeRange\nimport SnowlightCore\nimport SwiftUI\n']], [AGE_WAIT, ['import UIKit\n']], [ALERTS_DESK, ['import Foundation\nimport SnowlightCore\n']],
  [ALERT_SCHOOL, ['import Foundation\nimport SnowlightCore\nimport UserNotifications\n']], [PHONE_NOTICES, ['import SnowlightCore\nimport UIKit\nimport UserNotifications\n']],
  [STORM_CARDS, ['import ActivityKit\nimport Foundation\nimport SnowlightCore\n']], [STORM_ATTRIBUTES, ['import ActivityKit\nimport SnowlightCore\n']], [SERVER_ADDRESS, ['import Foundation\n']], [JOIN_LINK, ['import Foundation\n']],
].map(([path, [imports]]) => [path, imports + SENT_TEXTS.filter(([file]) => file === path).map((one) => one[1]).join('\n')]));
const plistOf = (words) => `<plist version="1.0">${words.split(' ').map((word) => `<string>${word}</string>`).join('')}</plist>\n`;
const offPieces = (path) => OFF_TEXTS.filter(([file]) => file === path).map((one) => one[1]).join('\n');
SENT_CLEAN.set(ALERTS_DESK, `${SENT_CLEAN.get(ALERTS_DESK)}\n${offPieces(ALERTS_DESK)}`);
const ALERTS_CLEAN = new Map([
  ...[ALERTS_SECTION, ALERTS_OFFER, JOIN_PLACE].map((path) => [path, `import SnowlightCore\nimport SwiftUI\n\n${offPieces(path)}`]),
  [PUSH_RIGHTS, plistOf(PUSH_RIGHTS_HOLDS)],
  [ALERTS_PROJECT, `# alerts\n${ALERTS_APP_LINES.join('\n')}\n`],
]);
/** The widgets' own files as they are: each form is broken in them. */
const WIDGET_CLEAN = new Map([
  [WIDGET_LOCK, 'import SnowlightCore\nimport SwiftUI\nimport WidgetKit\n\nstruct LockWidget: Widget {\n    var body: some WidgetConfiguration {\n        StaticConfiguration(kind: "snowlight.lock", provider: LockProvider()) { entry in\n            LockFace(glance: entry.glance)\n        }\n        .configurationDisplayName(Glance.name.text)\n        .description(Glance.about.text)\n        .supportedFamilies([.accessoryCircular, .accessoryRectangular])\n    }\n}\nfunc hand(_ plan: GlancePlan, _ again: Date?, _ completion: @escaping (Timeline<LockEntry>) -> Void) {\n    completion(Timeline(entries: plan.entries.map { LockEntry($0) }, policy: again.map { TimelineReloadPolicy.after($0) } ?? TimelineReloadPolicy.never))\n}\nprivate func moment(_ milliseconds: Int64) -> Date {\n    Date(timeIntervalSince1970: Double(milliseconds) * 0.001)\n}\n'],
  [WIDGET_VIEWS, 'import SnowlightCore\nimport SwiftUI\nimport WidgetKit\n\nstruct LockFace: View {\n    let glance: Glance\n\n    var body: some View {\n        ZStack {\n            if let part = glance.round.ring {\n                LockRing(part: part)\n            }\n        }\n        .accessibilityElement(children: .ignore)\n        .accessibilityLabel(glance.spoken.text)\n        .widgetURL(glance.page)\n    }\n}\n'],
  [WIDGET_READS, 'import Foundation\nimport SnowlightCore\n\n@MainActor\nfinal class WidgetReads {\n    private let live = LiveSchool(site: SiteFetcher(), for: LiveReader.widget)\n\n    func read(_ school: HomeSchool) async -> GlancePlan {\n        if let kept = SharedPlace.kept(with: school) {\n            live.saved(kept)\n        }\n        live.show(school)\n        live.front(true)\n        let ground: NightGround? = NightFiles.ground(of: school)\n        let read = Reading(plan: live.glances(on: ground), ground: ground)\n        live.front(false)\n        await live.finished()\n        return read\n    }\n}\n'],
  [SHARED_PLACE, 'import Foundation\nimport SnowlightCore\n\nenum SharedPlace {\n    static func folder() -> URL? {\n        guard let group = Bundle.main.object(forInfoDictionaryKey: "SnowlightGroup") as? String else {\n            return nil\n        }\n        return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)\n    }\n    static func home(_ folder: Folder) -> SharedHome {\n        let file: URL = SharedHome.file(in: folder)\n        return SharedHome(try? Data(contentsOf: file), isThere: FileManager.default.fileExists(atPath: file.path))\n    }\n    static func put(_ home: HomeSchool?, _ folder: Folder) {\n        let file: URL = SharedHome.file(in: folder)\n        if let school = home {\n            try? SharedHome.bytes(of: school).write(to: file, options: .atomic)\n        } else {\n            try? FileManager.default.removeItem(at: file)\n        }\n    }\n' + nightForms(SHARED_PLACE) + '}\n'],
  [NIGHT_FILES, `import Foundation\nimport SnowlightCore\n\nenum NightFiles {\n${nightForms(NIGHT_FILES)}}\n`],
  [NIGHT_PICTURES, `import MapLibre\nimport SnowlightCore\nimport UIKit\n\n${nightForms(NIGHT_PICTURES)}`],
  [WIDGET_HOME, `import AppIntents\nimport SnowlightCore\nimport SwiftUI\nimport WidgetKit\n\n${nightForms(WIDGET_HOME)}`],
  [WIDGET_NIGHT, `import SnowlightCore\nimport SwiftUI\nimport WidgetKit\n\n${nightForms(WIDGET_NIGHT)}`],
  [WIDGET_LOOKS, `import AppIntents\nimport SnowlightCore\nimport SwiftUI\nimport WidgetKit\n\n${nightForms(WIDGET_LOOKS)}`],
  ...[WIDGET_HILL, WIDGET_BEAMS].map((path) => [path, `import SnowlightCore\nimport SwiftUI\nimport WidgetKit\n\n${nightForms(path)}`]),
  [LOCK_WIDGETS, 'import SnowlightCore\nimport WidgetKit\n\n@MainActor\nenum LockWidgets {\n    static let isThere: Bool = SharedPlace.folder() != nil\n\n    static func choose(_ home: HomeSchool?) {\n        if isThere, SharedPlace.put(home) {\n            drawAnew()\n        }\n    }\n    private static func drawAnew() {\n        if isThere {\n            WidgetCenter.shared.reloadAllTimelines()\n        }\n    }\n' + nightForms(LOCK_WIDGETS) + '}\n'],
]);
const WIDGET_PLIST_CLEAN = '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n\t<key>NSExtension</key>\n\t<dict>\n\t\t<key>NSExtensionPointIdentifier</key>\n\t\t<string>com.apple.widgetkit-extension</string>\n\t</dict>\n\t<key>SnowlightGroup</key>\n\t<string>group.$(SNOWLIGHT_APP_ID)</string>\n</dict>\n</plist>\n';
const PRIVACY_CLEAN = `<plist version="1.0">${PRIVACY_FILES[2][1].split(' ').map((word) => `<string>${word}</string>`).join('')}</plist>\n`;
const PARTS_CLEAN = `export const PREDICTION_PARTS = ${LIVE_PARTS};\nexport function partPath(part: number): string {\n  return \`predictions/parts/\${String(part)}.json\`;\n}\n`;
const WIDGET_GROUP_CLEAN = '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n\t<key>com.apple.security.application-groups</key>\n\t<array>\n\t\t<string>group.$(SNOWLIGHT_APP_ID)</string>\n\t</array>\n</dict>\n</plist>\n';
const WIDGET_PROJECT_CLEAN = `# the widgets\n${WIDGET_APP_LINES.join('\n').replace('  - project.yml\n', `  - project.yml\n${WIDGET_CARD_LINE}\n`)}\n    type: app-extension\n    settings:\n      base:\n        PRODUCT_NAME: SnowlightWidget\n`;
const CARD_PROJECT_CLEAN = `# the live card\n${CARD_APP_LINES.join('\n')}\n    type: app-extension.messages\n    settings:\n      base:\n        PRODUCT_NAME: SnowlightCard\n`;
/** The clean Shell/ThisInstall.swift, each of whose forms a sample breaks. */
const THIS_INSTALL_CLEAN = [
  'import Combine', 'import Foundation', 'import SnowlightCore', 'import UserNotifications', '@MainActor', 'final class ThisInstall: ObservableObject {',
  '    static let shared = ThisInstall()', '    private static let notice = "install.end"', '    private var notices: UNUserNotificationCenter {', '        UNUserNotificationCenter.current()', '    }',
  '    func look() {', '        if end?.remindsIn(ThisInstall.clock()) != nil {', '            notices.removeDeliveredNotifications(withIdentifiers: [ThisInstall.notice])', '        }', '    }',
  '    func remind() {', '        Task {', '            if isSet {', '                notices.removePendingNotificationRequests(withIdentifiers: [ThisInstall.notice])', '            } else if await isAllowed() {', '                await setNotice()', '            }', '        }', '    }',
  '    private func isAllowed() async -> Bool {', '        let allowed: Bool? = try? await notices.requestAuthorization(options: [.alert, .sound])', '        return allowed == true', '    }',
  '    private func setNotice() async {', '        let content = UNMutableNotificationContent()', '        giveNoticeWords(to: content, from: InstallEnd.notice)', '        content.sound = UNNotificationSound.default', '        let due = UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)', '        let request = UNNotificationRequest(identifier: ThisInstall.notice, content: content, trigger: due)', '        try? await notices.add(request)', '    }',
  '    private static func readEnd() -> InstallEnd? {', '        guard let place = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),', '              let bytes = try? Data(contentsOf: place) else {', '            return nil', '        }', '        return InstallEnd(profile: bytes)', '    }',
  '    private static var hours24: Bool {', '        let cycle: Locale.HourCycle = Locale.autoupdatingCurrent.hourCycle', '        return cycle == Locale.HourCycle.zeroToTwentyThree || cycle == Locale.HourCycle.oneToTwentyFour', '    }', '}', '',
].join('\n');
/** The clean file that makes the addresses of the site's three pages, and the site's own list of its pages. */
const SITE_PAGES_CLEAN = 'import Foundation\nprivate let sitePageAsked = "https://snowlightmap.com/?"\npublic enum SitePage {\n    case how\n    case privacy\n    case support\n    public var address: URL? {\n        return URL(string: sitePageAsked + name)\n    }\n    private var name: String {\n        switch self {\n        case .how:\n            return "how"\n        case .privacy:\n            return "app-privacy"\n        case .support:\n            return "support"\n        }\n    }\n}\n';
const LEGAL_TS_CLEAN = "const PAGES: readonly LegalPageName[] = ['privacy', 'terms', 'how', 'support', 'app-privacy'];\n";
/** (g) The app's own page in iOS Settings, in its one form (rule view.settings). */
const SETTINGS_CLEAN = 'import Foundation\nimport UIKit\nenum PhoneSettings {\n    @MainActor static var page: URL? {\n        URL(string: UIApplication.openSettingsURLString)\n    }\n}\n';
/** (g) The one file that asks where the phone is, in its forms (rule map.location). */
const LOCATION_CLEAN = [
  'import CoreLocation',
  'import SnowlightCore',
  'final class PhoneLocation: NSObject, CLLocationManagerDelegate {',
  '    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {',
  '        manager.requestWhenInUseAuthorization()',
  '        manager.requestLocation()',
  '    }',
  '    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {',
  '        guard let last = locations.last else {',
  '            return',
  '        }',
  '        end(with: PhonePlace(latitude: last.coordinate.latitude, longitude: last.coordinate.longitude))',
  '    }',
  '}',
  '',
].join('\n');
/** (g) The map engine's settings, a feed that makes the one host, and a host that makes its view. */
const MAP_ENGINE_CLEAN = `import Foundation\nimport MapLibre\nenum MapEngine {\n    static let prepared: Bool = {\n${MAP_ENGINE_LINES.map((line) => `        ${line}`).join('\n')}\n        return true\n    }()\n}\n${MAP_ENGINE_PLAIN.join('\n')}\n`;
const MAP_FEED_CLEAN = 'final class MapFeed {\n    private let records = SchoolRecords()\n    func make() {\n        let host = MapHost(sources: sources)\n    }\n    func start() {\n        records.start(site: site)\n    }\n}\n';
const MAP_HOST_CLEAN = 'import MapLibre\nfinal class MapHost {\n    func view(_ text: String) -> SnowlightMapView {\n        SnowlightMapView(frame: CGRect.zero, styleJSON: text)\n    }\n}\n';

/** A tree that every rule must pass: the allowed forms, side by side. */
const CLEAN = new Map([
  [SHOWN, SHOWN_CLEAN],
  [NAMES, 'import SwiftUI\nstruct SymbolName {\n    fileprivate let name: String\n    static let map = SymbolName(name: "map")\n    static let done = SymbolName(name: "checkmark.square")\n}\nstruct GlyphName {\n    fileprivate let name: String\n    var tabImage: Image {\n        Image(name, bundle: .module)\n    }\n    static let clock = GlyphName(name: "glyph.clock")\n}\n'],
  // A flat glyph: one path filled #000 (its fill-rule is not a fill).
  [GLYPH, glyph(FLAT_PATH)],
  // A comment may name what is banned; so may the debug tour, which no release build holds.
  [VIEW, view('ShownLabel(model.title) // never Text("x"), never Date() or String(x)')],
  [TOUR, '// The tour.\n#if DEBUG\nimport MetalKit\nlet key = "tour.name"\nlet said = String(describing: 3) + "Text(\\"x\\")"\n#if targetEnvironment(simulator)\nlet where = "#endif is only named in this string"\n#else\nlet where = "a phone"\n#endif\n#endif // DEBUG\n'],
  [CORE_FILE, core('let note = "Date() and Calendar.current are only named in this string"\n    if 3 != 4 { _ = note }')],
  // What SnowlightCore may write: explicit initializers, its own initializer through
  // self, a zone by its name, a fixed moment, a value's own field named now, a public
  // surface with no text in it, a switch inside a public enum.
  [CORE_STATE, 'import Foundation\n\npublic struct Moment: Equatable {\n    public let now: Int64\n    public static let zero: Moment = Moment(0)\n    init(_ value: Int64) {\n        now = value\n    }\n    init(copy other: Moment) {\n        self.init(other.now)\n    }\n    public func later(by step: Int64) -> Moment {\n        Moment.init(now + step)\n    }\n}\n\npublic enum Look: Equatable {\n    case light\n    case dark(Int)\n    var note: String {\n        switch self {\n        case .light:\n            return String()\n        case .dark:\n            return String(repeating: "x", count: 1)\n        }\n    }\n}\n\nfunc moment(_ input: Moment, in name: String) -> Int64? {\n    guard let zone = TimeZone(identifier: name) else {\n        return nil\n    }\n    let start = Date(timeIntervalSince1970: 0)\n    return input.now + Int64(zone.secondsFromGMT(for: start))\n}\n'],
  [SCREEN_FILE, 'struct Sample {\n    let title: ShownText\n}\n'],
  // The two places SnowlightCore's public surface may hold text.
  [`${CORE_WORDS}ShownText.swift`, 'public struct ShownText: Equatable {\n    public let drawnString: String\n    init(_ characters: String) {\n        drawnString = characters\n    }\n}\n'],
  [`${CORE_SCREENS}ShellModel.swift`, 'public struct SearchQuery: Equatable {\n    public var typed: String\n    public init() {\n        typed = String()\n    }\n}\n'],
  // The app words: the month table with "May" its fifth name, and the quoted separators.
  [APP_WORDS_SWIFT, tableWords(MONTHS)],
  [APP_WORDS_LIST, tableList(MONTHS)],
  // The app's formats join words they are handed and type none.
  [APP_FORMAT, 'enum AppFormat {\n    static func line(_ one: ShownText, _ other: ShownText) -> ShownText {\n        ShownText(one.drawnString + AppWords.w0.drawnString + other.drawnString)\n    }\n}\n'],
  [TEST_FILE, test('let fixed = Date(timeIntervalSince1970: 1_800_000_000)\n        let zone = TimeZone(identifier: "America/St_Johns")\n        let folder = Bundle.module.resourceURL\n        _ = (fixed, zone, folder)')],
  [`ios/SnowlightCore/Tests/SnowlightCoreTests/${THIS_MACHINE}`, 'import Foundation\nimport XCTest\nlet zone = TimeZone.current\nlet env = ProcessInfo.processInfo.environment\n'],
  // The one test file that starts a process (an exit test) and asks which platform it is on.
  [JUDGE_STOPS, judgeStops()],
  [TEST_COUNT, '# the tests\n2\n'],
  // A UI test may start the app, read the screen and read a file of its own bundle by path.
  [UI_TEST_FILE, uiTest('let url = Bundle(for: Sample.self).url(forResource: "light", withExtension: "txt", subdirectory: "tour-words/ui")\n        let words = try url.map { found in try String(contentsOf: found, encoding: .utf8) }\n        _ = (try app.snapshot().label, words)')],
  [UI_TEST_COUNT, '# the UI tests\n1\n'],
  [`${GOLDEN}sample.json`, '{}\n'],
  [WORKFLOW, workflow()],
  [PROJECT, PROJECT_CLEAN],
  ['ios/tools/build.sh', 'xcodebuild build CODE_SIGNING_ALLOWED=NO CODE_SIGN_IDENTITY=- ONLY_ACTIVE_ARCH=YES\nPIN_COMMIT=' + 'ab'.repeat(20) + '\n'],
  // (a) M6: the ignore file; the app's settings file; the phone script, whose team is a
  // reference or what it read at run time and whose phone is a variable; the guide, whose
  // address is a placeholder; an image's scale suffix, which is not an address.
  [IOS_GITIGNORE, `# the build\n${IGNORE_CLEAN}`],
  // (a) M6: the phone script in a workflow, as its dry run and its proof only.
  [PHONE_WORKFLOW, workflow({ run: '|\n          /bin/bash ios/tools/phone.sh --dry-run\n          /bin/bash ios/tools/phone.sh --prove-include\n          bash ios/tools/build.sh # CODE_SIGNING_ALLOWED=NO' })],
  [APP_CONFIG, '// The team is only ever a reference: DEVELOPMENT_TEAM = $(SNOWLIGHT_TEAM).\nSNOWLIGHT_APP_ID_NO = com.snowlightmap.app\nSNOWLIGHT_APP_ID_YES = com.snowlightmap.phone.unset\nSNOWLIGHT_APP_ID = $(SNOWLIGHT_APP_ID_$(CODE_SIGNING_ALLOWED))\n#include? "Local.xcconfig"\n'],
  [PHONE_SCRIPT, 'TEAM_FORM=\'^[A-Z0-9]{10}$\'\nSNOWLIGHT_TEAM=""\ncase "$key" in SNOWLIGHT_TEAM) team=$value ;; DEVELOPMENT_TEAM) seen=$value ;; esac\n[ "$team_id" = "" ] || echo "the team: from Local.xcconfig"\ncat > "$local" <<EOF\nSNOWLIGHT_TEAM = $team\nDEVELOPMENT_TEAM = \\$(SNOWLIGHT_TEAM)\nSNOWLIGHT_APP_ID = $2\nEOF\nxcodebuild build -destination "platform=iOS,id=$UDID" -allowProvisioningUpdates\nxcrun devicectl device install app --device "$DEVICE_ID" "$app"\n'],
  [GUIDE, '# On your iPhone\n\nSign in to Xcode with your Apple ID (an address such as you@example.com). Your team, ten\nletters and digits, is kept on the Mac only. Plug the owner\'s iPhone into the Mac; Apple\'s iPhone rules apply.\n'],
  ['ios/App/Assets.xcassets/Sample.imageset/Contents.json', '{"images":[{"filename":"sample@2x.png","scale":"2x"}]}\n'],
  [README, 'The team rule is signing.team; run 43204344211 read it.\n'],
  // The search field's binding, and the one view file that may hold the settings store.
  [SEARCH_VIEW, view('Color.clear.searchable(text: $query.typed, prompt: model.prompt.text)')],
  // Lengths below the size of a screen, and the width class, may be written in a view.
  [LAYOUT_VIEW, view('Color.clear.frame(width: 62, height: 299.5).padding(0.5).opacity(sizeClass == .regular ? 1 : 0x0)')],
  [WINDOW_STYLE, 'import SwiftUI\nfinal class AppearanceStore {\n    private let store: UserDefaults\n    init(store: UserDefaults = .standard) {\n        self.store = store\n    }\n}\n'],
  [SCHOOL_STORE, 'import SwiftUI\n@MainActor final class SchoolStore {\n    private let store: UserDefaults\n    init(store: UserDefaults = .standard) {\n        self.store = store\n    }\n}\n'],
  [FRIENDS_STORE, 'import SwiftUI\n@MainActor final class FriendsStore {\n    private let store: UserDefaults\n    init(store: UserDefaults = .standard) {\n        self.store = store\n    }\n}\n' + offPieces(FRIENDS_STORE)],
  // (g) The one file that asks where the phone is, once, after a tap.
  [PHONE_LOCATION, LOCATION_CLEAN],
  [PHONE_SETTINGS, SETTINGS_CLEAN],
  [THIS_INSTALL, THIS_INSTALL_CLEAN],
  [CARD_LINK, CARD_LINK_CLEAN],
  ...CARD_CLEAN,
  ...SENT_CLEAN,
  ...ALERTS_CLEAN,
  [CARD_PLIST, CARD_PLIST_CLEAN],
  [CARD_OPENS, CARD_OPENS_CLEAN],
  [APP_PLIST, APP_PLIST_CLEAN],
  [THIS_APP, THIS_APP_CLEAN],
  ...WIDGET_CLEAN,
  [WIDGET_PLIST, WIDGET_PLIST_CLEAN],
  [WIDGET_PRIVACY, PRIVACY_CLEAN],
  [CARD_PROJECT, CARD_PROJECT_CLEAN],
  [WIDGET_GROUP, WIDGET_GROUP_CLEAN],
  [WIDGET_PROJECT, WIDGET_PROJECT_CLEAN],
  // The one view file that knows the phone: its two names and ProcessInfo.
  [THIS_PHONE, 'import Foundation\nimport SnowlightCore\nenum ThisPhone {\n    static let hasOuterScreen: Bool = PhoneModel.hasOuterScreen(machine: ThisPhone.modelBytes())\n    private static func modelBytes() -> [UInt8] {\n        #if targetEnvironment(simulator)\n        guard let model = ProcessInfo.processInfo.environment["SIMULATOR_MODEL_IDENTIFIER"] else {\n            return []\n        }\n        return Array(model.utf8)\n        #else\n        var size = 0\n        guard sysctlbyname("hw.machine", nil, &size, nil, 0) == 0 else {\n            return []\n        }\n        var bytes = [UInt8](repeating: 0, count: size)\n        _ = sysctlbyname("hw.machine", &bytes, &size, nil, 0)\n        return bytes\n        #endif\n    }\n}\n'],
  // (g) The map engine: the kit's manifest with the pinned line; MapLibre imported and its
  // view made from style text in the tour and in the kit's Map/ folder; the network named in
  // the tour's guard.
  [KIT_PACKAGE, KIT_MANIFEST],
  [MAP_TOUR, '#if DEBUG\nimport MapLibre\nfunc probe(_ text: String) -> MLNMapView {\n    let map = MLNMapView(frame: .zero, styleJSON: text)\n    map.automaticallyAdjustsContentInset = false\n    MLNLoggingConfiguration.shared.loggingLevel = .verbose\n    return map\n}\n#endif\n'],
  [MAP_VIEW_FILE, 'import MapLibre\nfinal class SnowlightMapView: MLNMapView {\n    init(frame: CGRect, style text: String) {\n        super.init(frame: frame, styleJSON: text)\n    }\n}\n#if DEBUG\nfunc made(_ text: String) -> SnowlightMapView {\n    SnowlightMapView.init(frame: .zero, styleJSON: text)\n}\n#endif\n'],
  // (g) From M3 step 3a2: the map's names (a placeholder, a source, a layer, an image and a
  // committed style's path), the committed styles and the export they are checked against;
  // the one file that names the bundle and a URL and reads a style as text, in its one form;
  // the map host made inside #if DEBUG only, in the root view and in its own file.
  [MAP_NAMES, `enum MapNames {\n    static let resource = "snowlight-resource:/"\n    static let schools = "schools"\n    static let ground = "background"\n    static let space = "snowlight-school-space"\n    static let darkStyle = "Styles/dark.json"\n    static let kind = "kind"\n    static let programs = "Glow/glow.msl"\n    static let whole = "glow_whole_vertex"\n${MAP_ADDRESSES.map((one, at) => `    static let address${at} = "${one.literal}"`).join('\n')}\n}\n`],
  [MAP_PROGRAMS, 'struct Whole {\n    float4 at [[position]];\n};\n\nvertex Whole glow_whole_vertex(uint id [[vertex_id]]) {\n    return Whole{float4(0.0)};\n}\n'],
  [`${MAP_DIR}Styles/dark.json`, '{"version":8,"sources":{"schools":{"type":"vector"}},"layers":[{"id":"background","type":"background","filter":["==",["get","kind"],"x"]},{"id":"school-space","type":"symbol","source":"schools","layout":{"icon-image":"snowlight-school-space"}}]}\n'],
  [`${MAP_DIR}Styles/light.json`, '{"version":8,"sources":{"schools":{"type":"vector"}},"layers":[{"id":"background","type":"background"}]}\n'],
  [EXPORT_STYLE, "const RESOURCE = 'snowlight-resource:/';\nconst TILES = 'snowlight-tiles:/';\n"],
  [MAP_RESOURCES, 'import Foundation\nenum MapResources {\n    static func styleText(at path: String) -> String? {\n        guard let resources = Bundle.module.resourceURL else {\n            return nil\n        }\n        let folder = URL(fileURLWithPath: resources.path, isDirectory: true)\n        let file = folder.appendingPathComponent(path, isDirectory: false)\n        return try? String(contentsOf: file, encoding: .utf8)\n    }\n}\n'],
  [ROOT_VIEW, ROOT_VIEW_CLEAN],
  [`${MAP_DIR}MapHost.swift`, '#if DEBUG\nimport MapLibre\nstruct MapHost {\n    func made(_ text: String) -> SnowlightMapView {\n        SnowlightMapView(frame: CGRect.zero, styleJSON: text)\n    }\n}\n#endif\n'],
  [`${TOUR_DIR}TourNetwork.swift`, '#if DEBUG\nimport Foundation\nimport MapLibre\nfinal class TourNetwork: URLProtocol {\n    override class func canInit(with request: URLRequest) -> Bool {\n        true\n    }\n    static let session = URLSession(configuration: MLNNetworkConfiguration.sharedManager.sessionConfiguration)\n}\n#endif\n'],
  // (c) Route step 3: the one file that reads the clocks and the zone, in its three forms;
  // the one that reaches the network, for one live file of the four, with every setting it
  // must hold, its status codes (numbers are no lengths in Net/); and the site's own files
  // that name the live root and the four files.
  [DEVICE_CLOCK, DEVICE_CLOCK_CLEAN],
  [TOUR_MEASURE, TOUR_MEASURE_CLEAN],
  [LIVE_FETCHER, LIVE_FETCHER_CLEAN],
  [SITE_FETCHER, SITE_FETCHER_CLEAN],
  [PHONE_ONLINE, PHONE_ONLINE_CLEAN],
  [LIVE_SCHOOL, LIVE_SCHOOL_CLEAN],
  [KEPT_FILES, KEPT_FILES_CLEAN],
  [SITE_FILES, SITE_FILES_CLEAN],
  [LIVE_ADDRESS, LIVE_ADDRESS_CLEAN],
  [SCHOOL_LINK, SCHOOL_LINK_CLEAN],
  [SITE_PAGES, SITE_PAGES_CLEAN],
  [STORE_WORKFLOW, STORE_CLEAN],
  [STORE_SCRIPT_PATH, 'xcodebuild archive CODE_SIGNING_ALLOWED=NO\nxcodebuild -exportArchive -allowProvisioningUpdates\n'],
  [SITE_PAGES_SITE, LEGAL_TS_CLEAN],
  // (g) The map a build a person installs has: its addresses beside the site's, the one link,
  // the engine's settings, the one host and its one view.
  ['web/src/map/basemap/openfreemap.ts', MAP_ADDRESSES.filter((one) => one.site !== null && one.site[0].endsWith('openfreemap.ts')).map((one) => one.site[1]).join('\n')],
  ['web/src/map/basemap/attribution.ts', MAP_ADDRESSES.filter((one) => one.site !== null && one.site[0].endsWith('attribution.ts')).map((one) => one.site[1]).join('\n')],
  [MAP_ENGINE, MAP_ENGINE_CLEAN],
  [MAP_FEED, MAP_FEED_CLEAN],
  [MAP_HOST, MAP_HOST_CLEAN],
  [SITE_LIVE.preview, PREVIEW_CLEAN],
  [SITE_LIVE.files, FILES_TS_CLEAN],
  [SITE_LIVE.config, CONFIG_TS_CLEAN],
  [SITE_LIVE.generated, GENERATED_CLEAN],
  [SITE_LIVE.proxy, PROXY_CLEAN],
  [SITE_LIVE.parts, PARTS_CLEAN],
]);

/**
 * The samples: each adds files to the clean tree, or replaces some, and must be refused
 * by every rule it lists.
 * @type {Array<{ name: string, rules: string[], files: Array<[string, string | null]> }>}
 */
const SAMPLES = [
  // (b) Words in a view.
  { name: 'Text("LIVE"), all capitals', rules: ['words.literal', 'words.text'], files: [[VIEW, view('Text("LIVE")')]] },
  { name: 'Text("closed"), lower case', rules: ['words.literal', 'words.text'], files: [[VIEW, view('Text("closed")')]] },
  { name: 'a one-word accessibility label', rules: ['words.literal'], files: [[VIEW, view('ShownLabel(title).accessibilityLabel("Close")')]] },
  { name: 'a string with a value put in', rules: ['words.literal'], files: [[VIEW, view('Label("\\(count) schools", systemImage: name)')]] },
  { name: 'an empty string literal', rules: ['words.literal'], files: [[VIEW, view('ShownLabel(title).navigationTitle("")')]] },
  { name: 'a raw string literal', rules: ['words.literal'], files: [[VIEW, view('ShownLabel(title).navigationTitle(#"Lit"#)')]] },
  { name: 'a string literal over several lines', rules: ['words.literal'], files: [[VIEW, view('ShownLabel(title).help("""\n        Snow day\n        """)')]] },
  { name: 'Text(when, style: .time)', rules: ['words.text'], files: [[VIEW, view('Text(when, style: .time)')]] },
  { name: 'Text(share, format: .percent)', rules: ['words.text'], files: [[VIEW, view('Text(share, format: .percent)')]] },
  { name: 'Text(verbatim:) outside the one file', rules: ['words.text'], files: [[VIEW, view('Text(verbatim: name)')]] },
  { name: 'Text.init', rules: ['words.text'], files: [[VIEW, view('Text.init(verbatim: name)')]] },
  { name: 'Text that is not verbatim in the one file', rules: ['words.text'], files: [[SHOWN, 'extension ShownText {\n    var text: Text { Text(drawnString) }\n}\n']] },
  { name: 'count.formatted()', rules: ['words.system'], files: [[VIEW, view('ShownLabel(count.formatted())')]] },
  { name: 'String(localized: "x")', rules: ['words.system', 'words.literal'], files: [[VIEW, view('ShownLabel(String(localized: "x"))')]] },
  { name: 'String(describing:)', rules: ['words.system'], files: [[VIEW, view('ShownLabel(String(describing: status))')]] },
  { name: 'a number formatter', rules: ['words.system'], files: [[VIEW, view('let f = NumberFormatter()')]] },
  { name: 'a date format style', rules: ['words.system'], files: [[VIEW, view('let style = Date.FormatStyle.dateTime')]] },
  { name: 'a localized string key', rules: ['words.system'], files: [[VIEW, view('let key: LocalizedStringKey = title')]] },
  { name: 'a localized string resource', rules: ['words.system'], files: [[VIEW, view('let key: LocalizedStringResource = title')]] },
  { name: 'NSLocalizedString', rules: ['words.system'], files: [[VIEW, view('let t = NSLocalizedString(key, comment: note)')]] },
  { name: 'an attributed string', rules: ['words.system'], files: [[VIEW, view('let t = AttributedString(title)')]] },
  { name: 'a date picker', rules: ['words.system'], files: [[VIEW, view('DatePicker(selection: $when) { ShownLabel(title) }')]] },
  { name: 'Date() in a view', rules: ['view.device'], files: [[VIEW, view('let now = Date()')]] },
  { name: 'Date.now in a view', rules: ['view.device'], files: [[VIEW, view('let now = Date.now')]] },
  // A plain-string control given text the screen model did not hand over.
  { name: 'Button(option.choice.stored)', rules: ['words.value'], files: [[VIEW, view('Button(option.choice.stored) { }')]] },
  { name: "a navigation title that draws the phone's zone", rules: ['view.device'], files: [[VIEW, view('Color.clear.navigationTitle(TimeZone.current.identifier)')]] },
  { name: "an accessibility label from a color's text form", rules: ['words.value'], files: [[VIEW, view('ShownLabel(title).accessibilityLabel(Tokens.color(.ink, in: .light).hex)')]] },
  { name: "Button(ProcessInfo.processInfo.processName)", rules: ['view.device'], files: [[VIEW, view('Button(ProcessInfo.processInfo.processName) { }')]] },
  { name: 'what was typed, read outside its binding', rules: ['words.value'], files: [[VIEW, view('Button(query.typed) { }')]] },
  { name: 'what was typed, through a longer path than its binding', rules: ['words.value'], files: [[VIEW, view('Color.clear.searchable(text: $model.query.typed)')]] },
  { name: "a binding's raw value", rules: ['words.value'], files: [[VIEW, view('Button($query.typed.wrappedValue) { }')]] },
  { name: 'reflection over a model', rules: ['words.value'], files: [[VIEW, view('Button(Mirror(reflecting: model).children.first?.label ?? name) { }')]] },
  { name: 'the name of the function', rules: ['words.value'], files: [[VIEW, view('Button(#function) { }')]] },
  { name: 'the name of the file', rules: ['words.value'], files: [[VIEW, view('Button(#fileID) { }')]] },
  { name: 'a cast to text', rules: ['words.value'], files: [[VIEW, view('Button(value as? String ?? name) { }')]] },
  { name: 'another name in the one file that knows the phone', rules: ['words.literal'], files: [[THIS_PHONE, 'import Foundation\nenum ThisPhone {\n    static let model = "iPhone19,4"\n}\n']] },
  { name: 'one of its names with a value put in, in the one file that knows the phone', rules: ['words.literal'], files: [[THIS_PHONE, 'import Foundation\nenum ThisPhone {\n    static let key = "\\(prefix)hw.machine"\n}\n']] },
  { name: 'the clock, in the one file that knows the phone', rules: ['view.device'], files: [[THIS_PHONE, 'import Foundation\nenum ThisPhone {\n    static let now = Date()\n}\n']] },
  { name: 'ProcessInfo in a view other than the one that knows the phone', rules: ['view.device'], files: [[VIEW, view('let model = ProcessInfo.processInfo.environment.count')]] },
  { name: 'one of its names in a view other than the one that knows the phone', rules: ['words.literal'], files: [[VIEW, view('let key = "hw.machine"')]] },
  { name: 'a stored value read as it is, in the one file that holds the store', rules: ['view.device'], files: [[WINDOW_STYLE, 'import SwiftUI\nfinal class AppearanceStore {\n    private let store: UserDefaults\n    var said: String? {\n        store.string(forKey: name)\n    }\n}\n']] },
  { name: 'a stored value read as it is, in the file that holds the picked schools', rules: ['view.device'], files: [[SCHOOL_STORE, 'import SwiftUI\nfinal class SchoolStore {\n    private let store: UserDefaults\n    var said: [String]? {\n        store.stringArray(forKey: name)\n    }\n}\n']] },
  { name: 'a stored value read as it is, in the file that holds the group of friends', rules: ['view.device'], files: [[FRIENDS_STORE, 'import SwiftUI\nfinal class FriendsStore {\n    private let store: UserDefaults\n    var said: [String]? {\n        store.stringArray(forKey: name)\n    }\n}\n']] },
  { name: 'the settings store in the Settings screen', rules: ['view.device'], files: [['ios/SnowlightKit/Sources/SnowlightKit/Settings/SettingsScreen.swift', view('let store = UserDefaults.standard')]] },
  { name: 'a view that names SiteWords', rules: ['words.table'], files: [[VIEW, view('ShownLabel(SiteWords.appName)')]] },
  { name: 'a view that names AppWords', rules: ['words.table'], files: [[APP + 'Sample.swift', view('ShownLabel(AppWords.map)')]] },
  { name: 'a view that names SiteFormat', rules: ['words.table'], files: [[VIEW, view('ShownLabel(SiteFormat.clock(450))')]] },
  { name: 'a view that names DetailsWords', rules: ['words.table'], files: [[VIEW, view('ShownLabel(DetailsWords.said(codes))')]] },
  { name: 'a view that names SeasonWords', rules: ['words.table'], files: [[VIEW, view('ShownLabel(SeasonWords.line(days, since))')]] },
  { name: "a view that reads a ShownText's characters", rules: ['words.drawn'], files: [[VIEW, view('TextField(model.prompt.drawnString, text: $query)')]] },
  { name: '.description', rules: ['words.value'], files: [[VIEW, view('ShownLabel(status.description)')]] },
  { name: '.debugDescription', rules: ['words.value'], files: [[VIEW, view('ShownLabel(status.debugDescription)')]] },
  { name: '.localizedDescription', rules: ['words.value'], files: [[VIEW, view('ShownLabel(error.localizedDescription)')]] },
  { name: '.rawValue', rules: ['words.value'], files: [[VIEW, view('ShownLabel(choice.rawValue)')]] },
  { name: 'a shown word in the names file', rules: ['words.names'], files: [[NAMES, 'struct SymbolName {\n    static let title = SymbolName(name: "Snow day")\n}\n']] },
  { name: 'a capital in the names file', rules: ['words.names'], files: [[NAMES, 'struct SymbolName {\n    static let title = SymbolName(name: "Live")\n}\n']] },
  // (b) Words in SnowlightCore.
  { name: 'ShownText( outside Words/', rules: ['core.showntext'], files: [[CORE_FILE, core('let t = ShownText("Lit")')]] },
  { name: 'ShownText.init outside Words/', rules: ['core.showntext'], files: [[SCREEN_FILE, 'func sample(_ text: String) -> ShownText {\n    ShownText.init(text)\n}\n']] },
  { name: 'a ShownText made by .init in State/, with a word of its own', rules: ['core.showntext'], files: [['ios/SnowlightCore/Sources/SnowlightCore/State/Plant.swift', 'enum Plant {\n    static let open: ShownText = .init("Open today")\n}\n']] },
  { name: 'a ShownText made by .init in a screen model, from a stored form', rules: ['core.showntext'], files: [['ios/SnowlightCore/Sources/SnowlightCore/Screens/Plant.swift', 'struct Plant {\n    var shown: ShownText\n    mutating func set(_ choice: AppearanceOption) {\n        shown = .init(choice.stored)\n    }\n}\n']] },
  { name: 'ShownText passed around as a type', rules: ['core.showntext'], files: [[CORE_FILE, core('let kind = ShownText.self')]] },
  { name: 'another name for ShownText', rules: ['core.showntext'], files: [[CORE_FILE, 'typealias Words = ShownText\n']] },
  { name: 'an extension of ShownText outside Words/', rules: ['core.showntext'], files: [[CORE_FILE, 'extension ShownText {\n    static let lit = Self("Lit")\n}\n']] },
  // (b) Text in SnowlightCore's public surface.
  { name: "a choice's stored form made public", rules: ['core.publicstring'], files: [[CORE_STATE, 'public enum AppearanceChoice {\n    case system\n    public var stored: String {\n        switch self {\n        case .system:\n            return "system"\n        }\n    }\n}\n']] },
  { name: 'a public initializer that takes text', rules: ['core.publicstring'], files: [[CORE_STATE, 'public struct TokenColor {\n    public init?(hex: String) {\n        return nil\n    }\n}\n']] },
  { name: 'a public function that hands out text', rules: ['core.publicstring'], files: [[CORE_STATE, 'public func label(of value: Int) -> String {\n    String(value)\n}\n']] },
  { name: 'a public function that takes text over several lines', rules: ['core.publicstring'], files: [[`${CORE_WORDS}Plant.swift`, 'public func shown(\n    _ characters: Substring\n) -> ShownText {\n    ShownText(String(characters))\n}\n']] },
  { name: 'a public subscript that takes text', rules: ['core.publicstring'], files: [[CORE_STATE, 'public struct Table {\n    public subscript(key: String) -> Int {\n        0\n    }\n}\n']] },
  { name: 'a public enum whose raw values are text', rules: ['core.publicstring'], files: [[CORE_STATE, 'public enum Kind: String {\n    case lit\n}\n']] },
  { name: 'a case of a public enum that carries text', rules: ['core.publicstring'], files: [[CORE_STATE, 'public enum Said: Equatable {\n    case none\n    case note(String)\n}\n']] },
  { name: 'a public property whose type is left to the compiler', rules: ['core.publicstring'], files: [[CORE_STATE, 'public struct Plant {\n    public static let note = "Lit"\n}\n']] },
  { name: 'another public name for text', rules: ['core.publicstring'], files: [[CORE_STATE, 'public typealias Name = String\n']] },
  { name: 'a public extension', rules: ['core.publicstring'], files: [[CORE_STATE, 'public extension Look {\n    var name: String { String() }\n}\n']] },
  { name: 'a public protocol', rules: ['core.publicstring'], files: [[CORE_STATE, 'public protocol Named {\n    var name: String { get }\n}\n']] },
  { name: 'text kept public in the one file that may hold some', rules: ['core.publicstring'], files: [[`${CORE_SCREENS}ShellModel.swift`, 'public struct SearchQuery {\n    public var typed: String\n    public var said: String\n}\n']] },
  { name: 'a string literal in a screen model', rules: ['core.screenliteral'], files: [[SCREEN_FILE, 'struct Sample {\n    let note = "Not yet"\n}\n']] },
  // (b) The words only the app has.
  { name: 'an app word that is not on the list', rules: ['appwords.list'], files: [[APP_WORDS_SWIFT, appWords('My School', 'Call it', 'Lit')]] },
  { name: 'a listed word that is not in AppWords', rules: ['appwords.list'], files: [[APP_WORDS_LIST, appList('My School', 'Call it', 'Lit')]] },
  { name: 'a list line with no mark', rules: ['appwords.format'], files: [[APP_WORDS_LIST, '\towner\tMy School\napproved\towner\tCall it\n']] },
  { name: 'a list line marked with another word', rules: ['appwords.format'], files: [[APP_WORDS_LIST, 'fine\towner\tMy School\napproved\towner\tCall it\n']] },
  { name: 'a list line that does not say who', rules: ['appwords.format'], files: [[APP_WORDS_LIST, 'approved\t\tMy School\napproved\towner\tCall it\n']] },
  { name: 'an app word the site bans', rules: ['appwords.banned'], files: [[APP_WORDS_SWIFT, appWords('Maybe later')], [APP_WORDS_LIST, appList('Maybe later')]] },
  { name: 'an app word with an exclamation mark', rules: ['appwords.style'], files: [[APP_WORDS_SWIFT, appWords('Snow day!')], [APP_WORDS_LIST, appList('Snow day!')]] },
  { name: 'an app word with an em dash', rules: ['appwords.style'], files: [[APP_WORDS_SWIFT, appWords('Map \u2014 live')], [APP_WORDS_LIST, appList('Map \u2014 live')]] },
  { name: 'an app word with an emoji', rules: ['appwords.style'], files: [[APP_WORDS_SWIFT, appWords('Map \u{2744}')], [APP_WORDS_LIST, appList('Map \u{2744}')]] },
  { name: 'app words with no list', rules: ['appwords.list'], files: [[APP_WORDS_LIST, null]] },
  // The month exemption holds for "May" as the table's fifth name only (M1 4.2a).
  { name: 'the app words "May close"', rules: ['appwords.banned'], files: [[APP_WORDS_SWIFT, tableWords(MONTHS, 'May close')], [APP_WORDS_LIST, tableList(MONTHS, 'May close')]] },
  { name: 'a lone "May" outside the month table', rules: ['appwords.banned'], files: [[APP_WORDS_SWIFT, tableWords(MONTHS, 'May')], [APP_WORDS_LIST, tableList(MONTHS, 'May')]] },
  { name: 'the month table with April and May swapped', rules: ['appwords.banned'], files: [[APP_WORDS_SWIFT, tableWords(SWAPPED)], [APP_WORDS_LIST, tableList(SWAPPED)]] },
  // The list's quoted form: no line ends in a space, and a quoted word holds no escape.
  { name: 'a plain list line ending in a space', rules: ['appwords.format'], files: [[APP_WORDS_LIST, `${tableList(MONTHS)}approved\towner\tMy School \n`]] },
  { name: 'a quoted list word with a backslash', rules: ['appwords.format'], files: [[APP_WORDS_LIST, `${tableList(MONTHS)}approved\towner\t"\\u00b7"\n`]] },
  { name: "a string literal in the app's formats", rules: ['appformat.literal'], files: [[APP_FORMAT, 'enum AppFormat {\n    static let dash = ShownText(" - ")\n}\n']] },
  // (f) Our glyphs are flat.
  { name: 'a glyph with a mask', rules: ['glyph.flat'], files: [[GLYPH, glyph(`<mask id="m"><rect width="24" height="24"/></mask>${FLAT_PATH}`)]] },
  { name: 'a glyph in currentColor', rules: ['glyph.flat'], files: [[GLYPH, glyph('<path fill="currentColor" d="M3 7.2L8 3.6L8 17.9Z"/>')]] },
  { name: 'a glyph with a stroke', rules: ['glyph.flat'], files: [[GLYPH, glyph('<path fill="#000" stroke="#000" stroke-width="1.8" d="M3 7.2L8 3.6L8 17.9Z"/>')]] },
  { name: 'a glyph with two paths', rules: ['glyph.flat'], files: [[GLYPH, glyph(`${FLAT_PATH}${FLAT_PATH}`)]] },
  { name: 'a glyph filled other than #000', rules: ['glyph.flat'], files: [[GLYPH, glyph('<path fill="#1d9be6" fill-rule="evenodd" d="M3 7.2L8 3.6L8 17.9Z"/>')]] },
  // (b) English only.
  { name: 'a .lproj folder', rules: ['language.file'], files: [['ios/App/es.lproj/InfoPlist.txt', 'x\n']] },
  { name: 'a .strings file', rules: ['language.file'], files: [['ios/App/Localizable.strings', 'x\n']] },
  { name: 'a .stringsdict file', rules: ['language.file'], files: [['ios/App/Localizable.stringsdict', 'x\n']] },
  { name: 'a string catalog', rules: ['language.file'], files: [['ios/App/Localizable.xcstrings', '{}\n']] },
  // (c) Purity of SnowlightCore.
  { name: 'TimeZone.current in SnowlightCore', rules: ['core.device'], files: [[CORE_FILE, core('let zone = TimeZone.current')]] },
  { name: 'Calendar.current in SnowlightCore', rules: ['core.device'], files: [[CORE_FILE, core('let calendar = Calendar.current')]] },
  { name: 'a Calendar built by hand', rules: ['core.device'], files: [[CORE_FILE, core('let calendar = Calendar(identifier: .gregorian)')]] },
  { name: 'Date() in SnowlightCore', rules: ['core.device'], files: [[CORE_FILE, core('let now = Date()')]] },
  { name: 'Date() inside a string that puts it in', rules: ['core.device'], files: [[CORE_FILE, core('let said = "now \\(Date())"')]] },
  { name: 'Date.now in SnowlightCore', rules: ['core.device'], files: [[CORE_FILE, core('let now = Date.now')]] },
  { name: 'timeIntervalSinceNow', rules: ['core.device'], files: [[CORE_FILE, core('let age = posted.timeIntervalSinceNow')]] },
  { name: 'autoupdatingCurrent', rules: ['core.device'], files: [[CORE_FILE, core('let zone = TimeZone.autoupdatingCurrent')]] },
  { name: 'ProcessInfo', rules: ['core.device'], files: [[CORE_FILE, core('let env = ProcessInfo.processInfo.environment')]] },
  { name: 'something of our own named current', rules: ['core.device'], files: [[CORE_FILE, core('let current = 3')]] },
  { name: 'a date formatter in SnowlightCore', rules: ['core.formatter'], files: [[CORE_FILE, core('let f = DateFormatter()')]] },
  { name: 'an ISO date formatter in SnowlightCore', rules: ['core.formatter'], files: [[CORE_FILE, core('let f = ISO8601DateFormatter()')]] },
  { name: 'a format style in SnowlightCore', rules: ['core.formatter'], files: [[CORE_FILE, core('let s: IntegerFormatStyle<Int> = style')]] },
  { name: '.formatted( in SnowlightCore', rules: ['core.formatter'], files: [[CORE_FILE, core('let s = count.formatted()')]] },
  { name: 'a pattern engine: NSRegularExpression', rules: ['core.pattern'], files: [[CORE_FILE, core('let r = try? NSRegularExpression(pattern: p)')]] },
  { name: 'a pattern engine: Regex', rules: ['core.pattern'], files: [[CORE_FILE, core('let r = try? Regex(p)')]] },
  { name: 'a pattern engine: range(of:options: .regularExpression)', rules: ['core.pattern'], files: [[CORE_FILE, core('let r = text.range(of: p, options: .regularExpression)')]] },
  { name: 'a pattern engine: wholeMatch', rules: ['core.pattern'], files: [[CORE_FILE, core('let m = text.wholeMatch(of: p)')]] },
  { name: 'a pattern engine: firstMatch', rules: ['core.pattern'], files: [[CORE_FILE, core('let m = text.firstMatch(of: p)')]] },
  { name: 'a pattern engine: prefixMatch', rules: ['core.pattern'], files: [[CORE_FILE, core('let m = text.prefixMatch(of: p)')]] },
  { name: 'a character set', rules: ['core.pattern'], files: [[CORE_FILE, core('let s = CharacterSet.decimalDigits')]] },
  { name: 'trimming with the system list', rules: ['core.pattern'], files: [[CORE_FILE, core('let t = text.trimmingCharacters(in: .whitespacesAndNewlines)')]] },
  { name: '.whitespaces', rules: ['core.pattern'], files: [[CORE_FILE, core('let parts = text.components(separatedBy: .whitespaces)')]] },
  { name: 'isWhitespace', rules: ['core.pattern'], files: [[CORE_FILE, core('let blank = character.isWhitespace')]] },
  { name: 'isNumber', rules: ['core.pattern'], files: [[CORE_FILE, core('let digit = character.isNumber')]] },
  { name: 'isLetter', rules: ['core.pattern'], files: [[CORE_FILE, core('let letter = character.isLetter')]] },
  { name: 'wholeNumberValue', rules: ['core.pattern'], files: [[CORE_FILE, core('let n = character.wholeNumberValue')]] },
  { name: 'try!', rules: ['core.crash'], files: [[CORE_FILE, core('let value = try! parse(text)')]] },
  { name: 'as!', rules: ['core.crash'], files: [[CORE_FILE, core('let value = any as! Int')]] },
  { name: 'fatalError(', rules: ['core.crash'], files: [[CORE_FILE, core('fatalError()')]] },
  { name: 'preconditionFailure(', rules: ['core.crash'], files: [[CORE_FILE, core('preconditionFailure()')]] },
  { name: 'assertionFailure(', rules: ['core.crash'], files: [[CORE_FILE, core('assertionFailure()')]] },
  { name: 'a forced unwrap', rules: ['core.crash'], files: [[CORE_FILE, core('let first = rows.first!')]] },
  { name: 'a forced unwrap after a call', rules: ['core.crash'], files: [[CORE_FILE, core('let zone = zone(named: name)!.offset')]] },
  { name: 'a type that unwraps itself', rules: ['core.crash'], files: [[CORE_FILE, 'struct Sample {\n    var name: String!\n}\n']] },
  { name: 'import SwiftUI in SnowlightCore', rules: ['core.import'], files: [[CORE_FILE, 'import SwiftUI\n']] },
  { name: 'import of one Foundation type by name', rules: ['core.import'], files: [[CORE_FILE, 'import struct Foundation.Date\n']] },
  { name: '.current in a test that may not read it', rules: ['tests.device'], files: [[TEST_FILE, 'let zone = TimeZone.current\nlet f = try GoldenFile.family("sample")\n']] },
  { name: 'ProcessInfo in a test that may not read it', rules: ['tests.device'], files: [[TEST_FILE, 'let env = ProcessInfo.processInfo.environment\nlet f = try GoldenFile.family("sample")\n']] },
  { name: 'Date() in a test', rules: ['tests.device'], files: [[TEST_FILE, test('let now = Date()')]] },
  { name: 'Date.now in a test', rules: ['tests.device'], files: [[TEST_FILE, test('let now = Date.now')]] },
  { name: 'getenv("TZ") in a test', rules: ['tests.device'], files: [[TEST_FILE, test('let zone = getenv("TZ")')]] },
  { name: 'NSTimeZone.local in a test', rules: ['tests.device'], files: [[TEST_FILE, test('let zone = NSTimeZone.local')]] },
  { name: 'a test that reads a web address', rules: ['tests.network'], files: [[TEST_FILE, test('let page = try Data(contentsOf: URL(string: "https://example.invalid/x")!)')]] },
  { name: 'a test that starts a download', rules: ['tests.network'], files: [[TEST_FILE, test('URLSession.shared.dataTask(with: request) { _, _, _ in }.resume()')]] },
  { name: 'a network address in ThisMachineTests', rules: ['tests.network'], files: [[`ios/SnowlightCore/Tests/SnowlightCoreTests/${THIS_MACHINE}`, 'let where = "wss://example.invalid/live"\n']] },
  { name: 'a test that imports the network', rules: ['tests.import'], files: [[TEST_FILE, `import FoundationNetworking\n${test('_ = 1')}`]] },
  { name: "a test that imports Apple's Network framework", rules: ['tests.import'], files: [[TEST_FILE, `import Network\n${test('_ = 1')}`]] },
  { name: 'a test that may be skipped', rules: ['tests.skip'], files: [[TEST_FILE, test('throw XCTSkip("later")')]] },
  // (c) The same three in a UI test (M1 6.3).
  { name: 'Date() in a UI test', rules: ['tests.device'], files: [[UI_TEST_FILE, uiTest('let now = Date()')]] },
  { name: 'a UI test that reads a web address', rules: ['tests.network'], files: [[UI_TEST_FILE, uiTest('let page = try Data(contentsOf: URL(string: "https://example.invalid/x")!)')]] },
  { name: 'a UI test that may be skipped', rules: ['tests.skip'], files: [[UI_TEST_FILE, uiTest('throw XCTSkip("later")')]] },
  { name: 'a test skipped on a condition', rules: ['tests.skip'], files: [[TEST_FILE, test('try XCTSkipIf(true)')]] },
  { name: 'a test kept from one platform', rules: ['tests.skip'], files: [[TEST_FILE, `#if os(Linux)\n${test('_ = 1')}#endif\n`]] },
  { name: 'a count of tests that is not the source', rules: ['tests.count'], files: [[TEST_COUNT, '# the tests\n3\n']] },
  { name: 'no count of tests', rules: ['tests.count'], files: [[TEST_COUNT, null]] },
  { name: 'a count file that is not one number', rules: ['tests.count'], files: [[TEST_COUNT, '1\n2\n']] },
  // The one file that starts a process: only there, and there only by an exit test, with nothing
  // else of the platform asked, and no test left out or uncounted.
  { name: 'an exit test in another test file', rules: ['tests.device', 'tests.import'], files: [['ios/SnowlightCore/Tests/SnowlightCoreTests/OtherStopsTests.swift', judgeStops()]] },
  { name: 'the platform asked in another test file', rules: ['tests.skip'], files: [[TEST_FILE, `${JUDGE_PLATFORM}${test('_ = 1')}`]] },
  { name: "the exit tests' Bool asked in another test file", rules: ['tests.skip'], files: [[TEST_FILE, test('if judgeReadsNumbersWithApplesStrtod { return }')]] },
  { name: "the exit tests' Bool used to end a test of the judge early", rules: ['tests.skip', 'tests.count'], files: [[JUDGE_TESTS, test('if judgeReadsNumbersWithApplesStrtod { return }')]] },
  { name: "the exit tests' Bool held under another name in the judge's tests", rules: ['tests.skip', 'tests.count'], files: [[JUDGE_TESTS, test('let onApple = judgeReadsNumbersWithApplesStrtod\n        if onApple { return }')]] },
  { name: 'a process started by hand in the file of the exit tests', rules: ['tests.device'], files: [[JUDGE_STOPS, judgeStops('Process().launch()')]] },
  { name: 'a path of the machine in the file of the exit tests', rules: ['tests.device'], files: [[JUDGE_STOPS, judgeStops('let zone = "/etc/localtime"')]] },
  { name: 'a test kept from one platform in the file of the exit tests', rules: ['tests.skip'], files: [[JUDGE_STOPS, `${judgeStops()}#if canImport(Darwin)\nstruct More {\n    @Test func testMore() {}\n}\n#endif\n`]] },
  { name: 'the platform asked twice in the file of the exit tests', rules: ['tests.skip'], files: [[JUDGE_STOPS, `${judgeStops()}${JUDGE_PLATFORM}`]] },
  { name: 'a Swift Testing test with a trait', rules: ['tests.skip'], files: [[JUDGE_STOPS, judgeStops().replace('@Test func', '@Test(.disabled()) func')]] },
  { name: 'a known issue in the file of the exit tests', rules: ['tests.skip'], files: [[JUDGE_STOPS, judgeStops('withKnownIssue { #expect(1 == 2) }')]] },
  { name: 'a Swift Testing test that is not counted', rules: ['tests.count'], files: [[JUDGE_STOPS, judgeStops().replace('func testStops()', 'func stops()')]] },
  { name: 'a test Swift Testing never runs', rules: ['tests.count'], files: [[JUDGE_STOPS, judgeStops().replace('@Test func', 'func')]] },
  { name: 'a test method that is never run', rules: ['tests.count'], files: [[TEST_FILE, `${test('_ = 1')}extension SampleTests {\n    private func testHidden() {}\n}\n`]] },
  { name: 'a network address in SnowlightCore', rules: ['core.network'], files: [[CORE_FILE, core('let root = "https://live.invalid/v1/"')]] },
  // (a) Signing, secrets and billed machines.
  { name: 'DEVELOPMENT_TEAM with a team value', rules: ['signing.team'], files: [[PROJECT, `settings:\n  DEVELOPMENT_TEAM: ${TEAM_SHAPE}\n`]] },
  { name: 'DEVELOPMENT_TEAM with a team value, in a config file', rules: ['signing.team'], files: [['ios/Config/Base.xcconfig', `DEVELOPMENT_TEAM = ${TEAM_SHAPE}\n`]] },
  { name: 'DEVELOPMENT_TEAM with a team value, on a command line', rules: ['signing.team'], files: [['ios/tools/build.sh', `xcodebuild DEVELOPMENT_TEAM="${TEAM_SHAPE}" build\n`]] },
  { name: 'a signing identity', rules: ['signing.identity'], files: [[PROJECT, 'settings:\n  CODE_SIGN_IDENTITY: "Apple Development"\n']] },
  { name: 'a signing identity for one kit', rules: ['signing.identity'], files: [['ios/Config/Base.xcconfig', 'CODE_SIGN_IDENTITY[sdk=iphoneos*] = iPhone Developer\n']] },
  { name: 'an empty signing identity', rules: ['signing.identity'], files: [['ios/tools/build.sh', 'xcodebuild CODE_SIGN_IDENTITY="" build\n']] },
  { name: 'a provisioning profile', rules: ['signing.profile'], files: [[PROJECT, 'settings:\n  PROVISIONING_PROFILE_SPECIFIER: Snowlight\n']] },
  { name: 'a .p8 key', rules: ['signing.file'], files: [['ios/AuthKey.p8', null]] },
  { name: 'a .p12 identity', rules: ['signing.file'], files: [['ios/keys/identity.p12', null]] },
  { name: 'a .cer certificate', rules: ['signing.file'], files: [['ios/dist.cer', null]] },
  { name: 'a provisioning profile file', rules: ['signing.file'], files: [['ios/Snowlight.mobileprovision', null]] },
  { name: 'a .pem file', rules: ['signing.file'], files: [['ios/tools/key.pem', 'x\n']] },
  { name: 'a committed Local.xcconfig', rules: ['signing.file'], files: [[LOCAL_CONFIG, 'DEVELOPMENT_TEAM = $(inherited)\n']] },
  { name: 'a copy of Local.xcconfig being written', rules: ['signing.file'], files: [[`${LOCAL_CONFIG}.new`, 'DEVELOPMENT_TEAM = $(inherited)\n']] },
  { name: "Xcode's export of an account and its signing assets", rules: ['signing.file'], files: [['ios/owner.developerprofile', null]] },
  { name: 'a request for a certificate', rules: ['signing.file'], files: [['ios/tools/Snowlight.certSigningRequest', null]] },
  { name: 'a request for a certificate, short form', rules: ['signing.file'], files: [['ios/tools/request.csr', 'x\n']] },
  { name: 'a keychain', rules: ['signing.file'], files: [['ios/tools/signing.keychain', null]] },
  { name: "a keychain's database", rules: ['signing.file'], files: [['ios/tools/signing.keychain-db', null]] },
  // (a) M6: a profile, a signed app or an archive committed; the ignore line gone.
  { name: 'a macOS provisioning profile file', rules: ['signing.file'], files: [['ios/Snowlight.provisionprofile', null]] },
  { name: 'a signed app', rules: ['signing.file'], files: [['ios/out-phone/Snowlight.ipa', null]] },
  { name: 'a file of an archive', rules: ['signing.file'], files: [['ios/Snowlight.xcarchive/Info.plist', '<dict>\n</dict>\n']] },
  { name: 'ios/.gitignore without Local.xcconfig', rules: ['signing.ignore'], files: [[IOS_GITIGNORE, 'Snowlight.xcodeproj/\nout/\n']] },
  { name: 'ios/.gitignore that ignores Local.xcconfig, then takes it back', rules: ['signing.ignore'], files: [[IOS_GITIGNORE, `${IGNORE_CLEAN}!Local.xcconfig\n`]] },
  { name: 'ios/.gitignore with Local.xcconfig in a comment only', rules: ['signing.ignore'], files: [[IOS_GITIGNORE, 'Snowlight.xcodeproj/\nout/\n# Local.xcconfig*\n']] },
  { name: 'ios/.gitignore that ignores Local.xcconfig but not a copy being written', rules: ['signing.ignore'], files: [[IOS_GITIGNORE, 'Snowlight.xcodeproj/\nout/\nLocal.xcconfig\n']] },
  { name: 'ios/.gitignore that takes every settings file back', rules: ['signing.ignore'], files: [[IOS_GITIGNORE, `${IGNORE_CLEAN}!*.xcconfig\n`]] },
  { name: 'ios/.gitignore that takes everything back', rules: ['signing.ignore'], files: [[IOS_GITIGNORE, `${IGNORE_CLEAN}!*\n`]] },
  { name: 'ios/.gitignore that takes Local* back', rules: ['signing.ignore'], files: [[IOS_GITIGNORE, `${IGNORE_CLEAN}!/Local*\n`]] },
  { name: 'ios/.gitignore without out/', rules: ['signing.ignore'], files: [[IOS_GITIGNORE, 'Snowlight.xcodeproj/\nLocal.xcconfig*\n']] },
  { name: 'ios/.gitignore without the project', rules: ['signing.ignore'], files: [[IOS_GITIGNORE, 'out/\nLocal.xcconfig*\n']] },
  { name: 'ios/.gitignore that takes the build folder back', rules: ['signing.ignore'], files: [[IOS_GITIGNORE, `${IGNORE_CLEAN}!out/\n`]] },
  // (a) M6: a team value given to a team setting, in each place and form.
  { name: "the app's own team setting with a team value", rules: ['signing.team'], files: [[PHONE_SCRIPT, `SNOWLIGHT_TEAM = ${TEAM_LIKE}\n`]] },
  { name: 'DEVELOPMENT_TEAM given a word, not a reference', rules: ['signing.team'], files: [[APP_CONFIG, `DEVELOPMENT_TEAM = ${OWNER_WORD}\n`]] },
  { name: 'DEVELOPMENT_TEAM given a quoted value on a command line', rules: ['signing.team'], files: [[PHONE_SCRIPT, `xcodebuild build "DEVELOPMENT_TEAM=${TEAM_WORD}"\n`]] },
  { name: "an export's team id", rules: ['signing.team'], files: [[EXPORT_OPTIONS, `<dict>\n  <key>teamID</key>\n  <string>${TEAM_LIKE}</string>\n</dict>\n`]] },
  { name: "an entitlements file's team", rules: ['signing.team'], files: [['ios/App/Snowlight.entitlements', '<dict>\n  <key>com.apple.developer.team-identifier</key>\n  <string>owner</string>\n</dict>\n']] },
  { name: "a profile's team, pasted as text", rules: ['signing.team'], files: [['ios/tools/profile.plist', `<key>TeamIdentifier</key>\n<array>\n  <string>${TEAM_LIKE}</string>\n</array>\n`]] },
  { name: 'a team id given to a tool', rules: ['signing.team'], files: [[PHONE_SCRIPT, `TEAM_ID=${TEAM_WORD} bash other.sh\n`]] },
  { name: 'a team setting given a value in a comment', rules: ['signing.team'], files: [['ios/tools/build.sh', `# DEVELOPMENT_TEAM = ${TEAM_LIKE}\nxcodebuild build CODE_SIGNING_ALLOWED=NO\n`]] },
  // (a) M6: a team value on a line that says team, wherever it is, comments included.
  { name: 'a team value in the guide', rules: ['signing.team'], files: [[GUIDE, `Your team is ${TEAM_LIKE}.\n`]] },
  { name: 'a team value in a comment of a script', rules: ['signing.team'], files: [['ios/tools/build.sh', `# the owner's team: ${TEAM_LIKE}\nxcodebuild build CODE_SIGNING_ALLOWED=NO\n`]] },
  { name: 'a team value in ios/README.md', rules: ['signing.team'], files: [[README, `The team: ${TEAM_LIKE}\n`]] },
  { name: 'a team value in check-ios.mjs itself', rules: ['signing.team'], files: [[SELF, `// the team ${TEAM_LIKE}\n`]] },
  { name: 'a team value in a workflow', rules: ['signing.team'], files: [[WORKFLOW, workflow({ run: `echo team ${TEAM_LIKE}` })]] },
  { name: "a team value as a shell's default", rules: ['signing.team'], files: [[PHONE_SCRIPT, `export TEAM="\${OWNER:-${TEAM_LIKE}}"\n`]] },
  { name: "a team value as a shell's default, short form", rules: ['signing.team'], files: [[PHONE_SCRIPT, `team=\${1-${TEAM_LIKE}}\n`]] },
  { name: 'a team of letters only on a line that says team', rules: ['signing.team'], files: [[GUIDE, `Your team is ${TEAM_LETTERS}.\n`]] },
  // (a) M6: codesign's own output pasted into ios/README.md, the likeliest leak.
  { name: "an entitlements file's team pasted into ios/README.md", rules: ['signing.team'], files: [[README, `<key>com.apple.developer.team-identifier</key>\n<string>${TEAM_LIKE}</string>\n`]] },
  { name: "codesign's team key and value pasted into ios/README.md", rules: ['signing.team'], files: [[README, `\t[Key] com.apple.developer.team-identifier\n\t[Value]\n\t\t[String] ${TEAM_LIKE}\n`]] },
  { name: "codesign's TeamIdentifier pasted into ios/README.md", rules: ['signing.team'], files: [[README, `TeamIdentifier=${TEAM_LIKE}\n`]] },
  { name: "an App ID's prefix pasted into ios/README.md", rules: ['signing.team'], files: [[README, `\t\t[String] ${TEAM_LIKE}.com.snowlightmap.phone.proof\n`]] },
  { name: "a keychain group's prefix in a property list", rules: ['signing.team'], files: [['ios/App/Snowlight.entitlements', `<array>\n  <string>${TEAM_LIKE}.*</string>\n</array>\n`]] },
  { name: "the phone builds' separate identifier in ios/README.md", rules: ['signing.team'], files: [[README, `Installed ${PHONE_APP_ID_LIKE}.\n`]] },
  { name: "a profile's team name, pasted as text", rules: ['signing.team'], files: [['ios/tools/profile.plist', `<key>TeamName</key>\n<string>${PERSON_LIKE}</string>\n`]] },
  { name: 'a signing identity with its person, pasted into ios/README.md', rules: ['signing.identity'], files: [[README, `Authority=Apple Development: ${PERSON_LIKE} (${'B2'.repeat(5)})\n`]] },
  { name: 'an older signing identity with its person', rules: ['signing.identity'], files: [[GUIDE, `iPhone Developer: ${PERSON_LIKE}\n`]] },
  { name: "a personal team's name in the guide", rules: ['signing.identity'], files: [[GUIDE, `Choose ${PERSON_LIKE} (Personal Team).\n`]] },
  { name: "a personal team's name with an accent, in ios/README.md", rules: ['signing.identity'], files: [[README, `${['Zo\u00eb', 'Sample'].join(' ')} (Personal Team)\n`]] },
  { name: 'a team value in check-ios.mjs, given to a team setting', rules: ['signing.team'], files: [[SELF, `// TeamIdentifier = ${OWNER_WORD}\n`]] },
  // (a) M6: a device's id or name.
  { name: "an iPhone's UDID in a destination", rules: ['signing.device'], files: [[PHONE_SCRIPT, `xcodebuild build -destination 'platform=iOS,id=${UDID_LIKE}'\n`]] },
  { name: "an iPhone's UDID in a note", rules: ['signing.device'], files: [['ios/tools/notes.txt', `${UDID_LIKE}\n`]] },
  { name: "an iPhone's UDID in ios/README.md", rules: ['signing.device'], files: [[README, `Read on ${UDID_LIKE}.\n`]] },
  { name: 'an older UDID on a line about a device', rules: ['signing.device'], files: [[PHONE_SCRIPT, `UDID=${OLD_UDID_LIKE}\n`]] },
  { name: 'a CoreDevice identifier given to devicectl', rules: ['signing.device'], files: [[PHONE_SCRIPT, `xcrun devicectl device install app --device ${UUID_LIKE} Snowlight.app\n`]] },
  { name: "a phone's own name", rules: ['signing.device'], files: [[GUIDE, `${NAME_LIKE} is plugged in.\n`]] },
  { name: "a phone's own name in a workflow", rules: ['signing.device'], files: [[WORKFLOW, workflow({ run: `echo "${NAME_LIKE}"` })]] },
  { name: "an iPad's own name", rules: ['signing.device'], files: [[README, `${['Sample', 's iPad'].join("'")} was there.\n`]] },
  { name: "a Mac's own name", rules: ['signing.device'], files: [[GUIDE, `${['Sample', 's Mac'].join("'")} builds it.\n`]] },
  { name: "an Apple Watch's own name", rules: ['signing.device'], files: [[GUIDE, `${['Sample', 's Apple Watch'].join('\u2019')} was near.\n`]] },
  { name: "a phone's own name with an accent", rules: ['signing.device'], files: [[GUIDE, `${['Jos\u00e9', 's iPhone'].join("'")} is plugged in.\n`]] },
  { name: "an iPad's own name with a diaeresis", rules: ['signing.device'], files: [[README, `${['Zo\u00eb', 's iPad'].join('\u2019')} is off.\n`]] },
  { name: "a phone's ECID, as devicectl's JSON writes it", rules: ['signing.device'], files: [['ios/tools/devices.json', `{"ecid" : ${'1'.repeat(16)}}\n`]] },
  { name: "a phone's serial number, as devicectl's JSON writes it", rules: ['signing.device'], files: [[README, `"serialNumber" : "${'F2'.repeat(5)}",\n`]] },
  { name: "a phone's ECID in hex", rules: ['signing.device'], files: [[GUIDE, `ECID: 0x${'0a'.repeat(7)}\n`]] },
  // (a) M6: an Apple ID.
  { name: 'an Apple ID in a comment of a script', rules: ['signing.email'], files: [['ios/tools/build.sh', `# signed in as ${EMAIL_LIKE}\nxcodebuild build CODE_SIGNING_ALLOWED=NO\n`]] },
  { name: 'an Apple ID in the guide', rules: ['signing.email'], files: [[GUIDE, `Sign in as ${EMAIL_LIKE}.\n`]] },
  { name: 'an Apple ID in a workflow', rules: ['signing.email'], files: [[WORKFLOW, workflow({ run: `echo ${EMAIL_LIKE}` })]] },
  { name: 'an Apple ID in check-ios.mjs itself', rules: ['signing.email'], files: [[SELF, `// ${EMAIL_LIKE}\n`]] },
  // (a) M6: a profile named or pasted.
  { name: "an export's provisioning profiles", rules: ['signing.profile'], files: [[EXPORT_OPTIONS, '<dict>\n  <key>provisioningProfiles</key>\n  <dict/>\n</dict>\n']] },
  { name: "a profile's own keys, pasted as text", rules: ['signing.profile'], files: [['ios/tools/profile.plist', '<key>ProvisionedDevices</key>\n<array/>\n']] },
  { name: "a profile's every-device key", rules: ['signing.profile'], files: [['ios/tools/profile.plist', '<key>ProvisionsAllDevices</key>\n<true/>\n']] },
  { name: "a profile's App ID name", rules: ['signing.profile'], files: [['ios/tools/profile.plist', '<key>AppIDName</key>\n<string>Snowlight</string>\n']] },
  // (a) M6: only tools/phone.sh signs, on the owner's Mac; CI never does.
  { name: "Xcode's provisioning flag in a CI script", rules: ['signing.build'], files: [['ios/tools/build.sh', 'xcodebuild build -allowProvisioningUpdates\n']] },
  { name: "Xcode's device registration flag in a CI script", rules: ['signing.build'], files: [['ios/tools/ui-test.sh', 'xcodebuild test -allowProvisioningDeviceRegistration\n']] },
  { name: 'signing allowed in a CI script', rules: ['signing.build'], files: [['ios/tools/build.sh', 'xcodebuild build CODE_SIGNING_ALLOWED=YES\n']] },
  { name: 'signing allowed in the project', rules: ['signing.build'], files: [[PROJECT, 'settings:\n  CODE_SIGNING_ALLOWED: "YES"\n']] },
  { name: 'the phone script in a workflow, signing', rules: ['workflow.signing'], files: [[WORKFLOW, workflow({ run: 'bash ios/tools/phone.sh' })]] },
  { name: 'the phone script in a workflow, with Debug', rules: ['workflow.signing'], files: [[WORKFLOW, workflow({ run: 'bash ios/tools/phone.sh --debug' })]] },
  { name: 'the phone script in a workflow, dry and then not', rules: ['workflow.signing'], files: [[WORKFLOW, workflow({ run: 'bash ios/tools/phone.sh --dry-run && bash ios/tools/phone.sh --open' })]] },
  { name: 'open.command in a workflow', rules: ['workflow.signing'], files: [[WORKFLOW, workflow({ run: 'bash ios/open.command' })]] },
  { name: "Xcode's provisioning flag in a workflow", rules: ['workflow.signing', 'signing.build'], files: [[WORKFLOW, workflow({ run: 'xcodebuild build -allowProvisioningUpdates' })]] },
  { name: 'signing allowed in a workflow', rules: ['signing.build'], files: [[WORKFLOW, workflow({ run: 'xcodebuild build CODE_SIGNING_ALLOWED=YES' })]] },
  { name: 'runs-on: macos-latest', rules: ['runner.label'], files: [[WORKFLOW, workflow({ runner: 'macos-latest' })]] },
  { name: 'runs-on: macos-26-xlarge', rules: ['runner.label'], files: [[WORKFLOW, workflow({ runner: 'macos-26-xlarge' })]] },
  { name: 'runs-on: macos-26-large', rules: ['runner.label'], files: [[WORKFLOW, workflow({ runner: 'macos-26-large' })]] },
  { name: 'runs-on from a matrix', rules: ['runner.label'], files: [[WORKFLOW, workflow({ runner: '${{ matrix.os }}' })]] },
  { name: 'runs-on as a list', rules: ['runner.label'], files: [[WORKFLOW, workflow({ runner: '[self-hosted, macOS]' })]] },
  { name: 'a workflow that reads a secret', rules: ['workflow.secrets'], files: [[WORKFLOW, workflow({ run: 'echo ${{ secrets.SOMETHING }}' })]] },
  { name: 'an action that is not one of the three', rules: ['workflow.uses'], files: [[WORKFLOW, workflow({ uses: 'actions/cache@v4' })]] },
  { name: 'an allowed action at another version', rules: ['workflow.uses'], files: [[WORKFLOW, workflow({ uses: 'actions/checkout@v4' })]] },
  { name: 'permissions wider than reading', rules: ['workflow.permissions'], files: [[WORKFLOW, workflow({ permissions: 'permissions:\n  contents: write' })]] },
  { name: 'permissions with a second line', rules: ['workflow.permissions'], files: [[WORKFLOW, workflow({ permissions: 'permissions:\n  contents: read\n  id-token: write' })]] },
  { name: 'no permissions at all', rules: ['workflow.permissions'], files: [[WORKFLOW, workflow({ permissions: 'env:\n  A: b' })]] },
  { name: 'permissions set by a job', rules: ['workflow.permissions'], files: [[WORKFLOW, workflow({ run: 'echo ok\n    permissions:\n      contents: write' })]] },
  { name: 'permissions set by a job under a quoted key', rules: ['workflow.permissions'], files: [[WORKFLOW, workflow({ run: 'echo ok\n    "permissions": write-all' })]] },
  // (a) The same, written in forms a line reader could miss.
  { name: 'a billed runner under a quoted key', rules: ['runner.label'], files: [[WORKFLOW, workflow().replace('    runs-on: macos-26', '    "runs-on": macos-26-xlarge')]] },
  { name: 'a billed runner in a flow mapping', rules: ['runner.label'], files: [[WORKFLOW, workflow().replace('    runs-on: macos-26', '    { runs-on: macos-26-xlarge }')]] },
  { name: 'another action in flow style', rules: ['workflow.uses'], files: [[WORKFLOW, workflow({ run: 'echo ok\n  two:\n    runs-on: ubuntu-24.04\n    steps: [{uses: actions/cache@v4}]' })]] },
  { name: 'every secret printed at once', rules: ['workflow.secrets'], files: [[WORKFLOW, workflow({ run: "echo '${{ toJSON(secrets) }}'" })]] },
  { name: "the run's own token", rules: ['workflow.secrets'], files: [[WORKFLOW, workflow({ run: 'echo ${{ github.token }}' })]] },
  { name: 'the whole github context', rules: ['workflow.secrets'], files: [[WORKFLOW, workflow({ run: "echo '${{ toJSON(github) }}'" })]] },
  { name: "a trigger with the repository's rights on a fork's change", rules: ['workflow.secrets'], files: [[WORKFLOW, workflow().replace('on: push', 'on: pull_request_target')]] },
  { name: 'a key spelled by number', rules: ['workflow.syntax'], files: [[WORKFLOW, workflow().replace('    runs-on: macos-26', '    "runs\\x2don": macos-26-xlarge')]] },
  { name: 'a YAML tag', rules: ['workflow.syntax'], files: [[WORKFLOW, workflow({ run: '!!binary bWFjb3MtMjYteGxhcmdl' })]] },
  // (c) Swift tests in CI always run in a stated zone that is not UTC.
  { name: 'a Swift test run that states no zone', rules: ['workflow.zone'], files: [[WORKFLOW, workflow({ tests: '      - run: swift test --package-path ios/SnowlightCore' })]] },
  { name: 'a Swift test run that states TZ only', rules: ['workflow.zone'], files: [[WORKFLOW, workflow({ tests: '      - name: Core tests\n        env:\n          TZ: America/St_Johns\n        run: swift test --package-path ios/SnowlightCore' })]] },
  { name: 'a Swift test run whose two zones differ', rules: ['workflow.zone'], files: [[WORKFLOW, workflow({ tests: zonedTests('America/St_Johns', 'Pacific/Kiritimati') })]] },
  { name: 'a Swift test run under UTC', rules: ['workflow.zone'], files: [[WORKFLOW, workflow({ tests: zonedTests('UTC') })]] },
  { name: 'a Swift test run under UTC by another name', rules: ['workflow.zone'], files: [[WORKFLOW, workflow({ tests: zonedTests('Etc/GMT') })]] },
  { name: 'a Swift test run with the zone in its command only', rules: ['workflow.zone'], files: [[WORKFLOW, workflow({ tests: '      - run: TZ=UTC SNOWLIGHT_EXPECT_ZONE=UTC swift test --package-path ios/SnowlightCore' })]] },
  // (a) A team value in the forms Xcode and XcodeGen also read.
  { name: 'DEVELOPMENT_TEAM for one kit with a team value', rules: ['signing.team'], files: [[PROJECT, `settings:\n  DEVELOPMENT_TEAM[sdk=iphoneos*]: ${TEAM_SHAPE}\n`]] },
  { name: "XcodeGen's DevelopmentTeam attribute with a team value", rules: ['signing.team'], files: [[PROJECT, `targets:\n  Snowlight:\n    attributes:\n      DevelopmentTeam: ${TEAM_SHAPE}\n`]] },
  { name: 'a team value in a property list', rules: ['signing.team'], files: [['ios/App/Signing.plist', `<dict>\n  <key>DevelopmentTeam</key>\n  <string>${TEAM_SHAPE}</string>\n</dict>\n`]] },
  // (e) Debug code that a release build would hold.
  { name: 'tour code with no #if DEBUG at all', rules: ['tour.debug'], files: [[TOUR, 'import SwiftUI\nlet key = "tour.name"\n']] },
  { name: 'an import before the #if DEBUG of a tour file', rules: ['tour.debug'], files: [[TOUR, 'import MetalKit\n#if DEBUG\nlet key = "tour.name"\n#endif\n']] },
  { name: 'tour code after the #endif', rules: ['tour.debug'], files: [[TOUR, '#if DEBUG\nlet key = "tour.name"\n#endif\nlet late = 3\n']] },
  { name: 'a tour file whose debug block has an #else', rules: ['tour.debug'], files: [[TOUR, '#if DEBUG\nlet key = "tour.name"\n#else\nlet key = "none"\n#endif\n']] },
  { name: 'a tour file under another condition', rules: ['tour.debug'], files: [[TOUR, '#if os(iOS)\nlet key = "tour.name"\n#endif\n']] },
  { name: 'a tour file under DEBUG or something else', rules: ['tour.debug'], files: [[TOUR, '#if DEBUG || TESTFLIGHT\nlet key = "tour.name"\n#endif\n']] },
  { name: 'a tour folder in the app, outside #if DEBUG', rules: ['tour.debug'], files: [[APP + 'Tour/Sample.swift', 'let key = "tour.name"\n']] },
  { name: 'a tour file whose #if DEBUG is never closed', rules: ['tour.debug'], files: [[TOUR, '#if DEBUG\nlet key = "tour.name"\n']] },
  // (d) Families.
  { name: 'a golden family no test names', rules: ['families.unnamed'], files: [[`${GOLDEN}orphan.json`, '{}\n']] },
  { name: 'a golden family named only in a comment', rules: ['families.unnamed'], files: [[TEST_FILE, '// GoldenFile.family("sample")\n']] },
  { name: 'a test that names a family that is not there', rules: ['families.missing'], files: [[TEST_FILE, 'let a = try GoldenFile.family("sample")\nlet b = try GoldenFile.family("gone")\n']] },
];

// Every entry of the lists of the clock, the zone, the environment, the network and the
// device is planted, by its own example, everywhere its list applies: in SnowlightCore, in a
// test, in a view. A pattern that stops matching its example fails the self-test.
for (const [, what, example] of CLOCK_ZONE) {
  SAMPLES.push({ name: `in SnowlightCore: ${what}`, rules: ['core.device'], files: [[CORE_FILE, core(example)]] });
  SAMPLES.push({ name: `in a test: ${what}`, rules: ['tests.device'], files: [[TEST_FILE, test(example)]] });
  SAMPLES.push({ name: `in a view: ${what}`, rules: ['view.device'], files: [[VIEW, view(example)]] });
}
for (const [, what, example] of ENVIRONMENT) {
  SAMPLES.push({ name: `in SnowlightCore: ${what}`, rules: ['core.device'], files: [[CORE_FILE, core(example)]] });
  SAMPLES.push({ name: `in a test: ${what}`, rules: ['tests.device'], files: [[TEST_FILE, test(example)]] });
}
for (const [, what, example] of NETWORK) {
  SAMPLES.push({ name: `in SnowlightCore: ${what}`, rules: ['core.network'], files: [[CORE_FILE, core(example)]] });
  SAMPLES.push({ name: `in a test: ${what}`, rules: ['tests.network'], files: [[TEST_FILE, test(example)]] });
  SAMPLES.push({ name: `in a view: ${what}`, rules: ['view.network'], files: [[VIEW, view(example)]] });
}
for (const [, what, example] of VIEW_DEVICE) {
  SAMPLES.push({ name: `in a view: ${what}`, rules: ['view.device'], files: [[VIEW, view(example)]] });
}
for (const [, what, example] of VIEW_LAYOUT) {
  SAMPLES.push({ name: `in a view: ${what}`, rules: ['view.layout'], files: [[VIEW, view(example)]] });
}
SAMPLES.push(
  { name: 'a view sized for the iPhone 17 Pro', rules: ['view.layout'], files: [[LAYOUT_VIEW, view('Color.clear.frame(width: 402, height: 874)')]] },
  { name: 'a screen-sized length written with a fraction and a separator', rules: ['view.layout'], files: [[LAYOUT_VIEW, view('Color.clear.frame(maxWidth: 1_000.5)')]] },
);
for (const [, what, example] of UNSAFE) {
  SAMPLES.push({ name: `in SnowlightCore: ${what}`, rules: ['code.unsafe'], files: [[CORE_FILE, core(example)]] });
  SAMPLES.push({ name: `in a view: ${what}`, rules: ['code.unsafe'], files: [[VIEW, view(example)]] });
  SAMPLES.push({ name: `in the tour: ${what}`, rules: ['code.unsafe'], files: [[TOUR, `#if DEBUG\nfunc sample() {\n    ${example}\n}\n#endif\n`]] });
  SAMPLES.push({ name: `in Tour/TourMeasure.swift, beside its one read: ${what}`, rules: ['code.unsafe'], files: [[TOUR_MEASURE, TOUR_MEASURE_CLEAN.replace('    static func footprint()', `    static func sample() {\n        ${example}\n    }\n    static func footprint()`)]] });
}
SAMPLES.push(
  { name: "the footprint's read written twice in Tour/TourMeasure.swift", rules: ['code.unsafe'], says: 'Tour/TourMeasure.swift may use it only', files: [[TOUR_MEASURE, TOUR_MEASURE_CLEAN.replace('        return result == KERN_SUCCESS', `        let again: kern_return_t = ${TOUR_MEASURE_CALL}\n        return again == KERN_SUCCESS && result == KERN_SUCCESS`)]] },
  { name: "the footprint's read in another tour file", rules: ['code.unsafe'], files: [[`${TOUR_DIR}Tour.swift`, TOUR_MEASURE_CLEAN]] },
);
for (const [, what, example] of CORE_HOST) {
  SAMPLES.push({ name: `in SnowlightCore: ${what}`, rules: ['core.device'], files: [[CORE_FILE, core(example)]] });
}
for (const [, what, example] of TEST_HOST) {
  SAMPLES.push({ name: `in a test: ${what}`, rules: ['tests.device'], files: [[TEST_FILE, test(example)]] });
  SAMPLES.push({ name: `in ThisMachineTests: ${what}`, rules: ['tests.device'], files: [[`ios/SnowlightCore/Tests/SnowlightCoreTests/${THIS_MACHINE}`, `import Foundation\nfunc sample() {\n    ${example}\n}\n`]] });
}
// The forms the second look at M0a's guards planted and saw pass: each by itself.
SAMPLES.push(
  { name: 'text made by an initializer whose type is left to the compiler, in a view', rules: ['words.value'], files: [[VIEW, view('let said: String = .init(42)\n        return Button(said) { }')]] },
  { name: 'a word spelled from numbers, in a view', rules: ['words.value'], files: [[VIEW, view('Button(Character(Unicode.Scalar(UInt8(65))).uppercased()) { }')]] },
  { name: 'a testable import of SnowlightCore in the kit', rules: ['view.import'], files: [[VIEW, `@testable import SnowlightCore\n${view('ShownLabel(model.title)')}`]] },
  { name: 'a testable import of SnowlightCore in the app', rules: ['view.import'], files: [[APP + 'Sample.swift', '@testable import SnowlightCore\nimport SwiftUI\n']] },
  { name: 'a testable import of SnowlightCore in the tour', rules: ['view.import'], files: [[TOUR, '#if DEBUG\n@testable import SnowlightCore\nlet key = "tour.name"\n#endif\n']] },
  { name: 'an SPI import of SnowlightCore in the kit', rules: ['view.import'], files: [[VIEW, `@_spi(Words) import SnowlightCore\n${view('ShownLabel(model.title)')}`]] },
  { name: 'a path on this machine in SnowlightCore', rules: ['core.device'], files: [[CORE_FILE, core('let zone = "/etc/localtime"')]] },
  { name: 'a path on this machine in a test', rules: ['tests.device'], files: [[TEST_FILE, test('let zone = FileManager.default.contents(atPath: "/etc/localtime")')]] },
);
// The forms the first critic of M0a planted in an export and saw pass: each by itself.
for (const example of [
  'let now = Date.init()', 'let now = NSDate()', 'let zone = NSTimeZone.local', 'let zone = NSTimeZone.system',
  'let now = CFAbsoluteTimeGetCurrent()', 'let now = Date.timeIntervalSinceReferenceDate',
  'let calendar = NSCalendar(identifier: .gregorian)',
]) {
  SAMPLES.push({ name: `in SnowlightCore, as planted: ${example}`, rules: ['core.device'], files: [[CORE_FILE, core(example)]] });
}

// (g) The map engine (M3 2.1, 2.4), from step 1b.
SAMPLES.push(
  { name: 'import MapLibre in Shell/RootView.swift', rules: ['map.import'], files: [[ROOT_VIEW, 'import MapLibre\nimport SwiftUI\n']] },
  { name: 'MLNMapView named in Shell/Shown.swift', rules: ['map.mln'], files: [[SHOWN, 'import SwiftUI\nextension ShownText {\n    var text: Text { Text(verbatim: drawnString) }\n}\nfunc label(_ map: MLNMapView, with text: ShownText) {\n}\n']] },
  { name: 'MapLibre imported in SnowlightCore', rules: ['map.import', 'core.import'], files: [[CORE_FILE, 'import MapLibre\n']] },
  { name: 'the map package at exact: "7.0.0"', rules: ['map.package'], files: [[KIT_PACKAGE, KIT_MANIFEST.replace('exact: "7.1.0"', 'exact: "7.0.0"')]] },
  { name: 'the map package from a version on', rules: ['map.package'], files: [[KIT_PACKAGE, KIT_MANIFEST.replace('exact: "7.1.0"', 'from: "7.1.0"')]] },
  { name: 'no map package line', rules: ['map.package'], files: [[KIT_PACKAGE, KIT_MANIFEST.replace(MAP_PACKAGE_LINE, '')]] },
  { name: 'a second package fetched by address', rules: ['map.package'], files: [[KIT_PACKAGE, KIT_MANIFEST.replace('// .package(url: "https://example.com/other"', '.package(url: "https://example.com/other"')]] },
  { name: 'MLNMapView(frame: bounds)', rules: ['map.view'], files: [[MAP_TOUR, '#if DEBUG\nimport MapLibre\nfunc probe(_ bounds: CGRect) -> MLNMapView {\n    MLNMapView(frame: bounds)\n}\n#endif\n']] },
  { name: 'SnowlightMapView(frame: .zero)', rules: ['map.view'], files: [[MAP_FILE, 'import MapLibre\nfunc made() -> SnowlightMapView {\n    SnowlightMapView(frame: .zero)\n}\n']] },
  { name: 'map.styleURL = nil', rules: ['map.view'], files: [[MAP_TOUR, '#if DEBUG\nimport MapLibre\nfunc probe(_ map: MLNMapView) {\n    map.styleURL = nil\n}\n#endif\n']] },
  { name: 'map.reloadStyle(nil)', rules: ['map.view'], files: [[MAP_FILE, 'import MapLibre\nfunc again(_ map: SnowlightMapView) {\n    map.reloadStyle(nil)\n}\n']] },
  { name: 'a super.init in the map view subclass without styleJSON:', rules: ['map.view'], files: [[MAP_VIEW_FILE, 'import MapLibre\nfinal class SnowlightMapView: MLNMapView {\n    override init(frame: CGRect) {\n        super.init(frame: frame)\n    }\n}\n']] },
  { name: 'URLSession.shared in Tour/Tour.swift', rules: ['tour.network'], files: [[`${TOUR_DIR}Tour.swift`, '#if DEBUG\nimport Foundation\nlet session = URLSession.shared\n#endif\n']] },
  { name: 'URLSessionConfiguration.ephemeral in Tour/TourFixtures.swift', rules: ['tour.network'], files: [[`${TOUR_DIR}TourFixtures.swift`, '#if DEBUG\nimport Foundation\nlet configuration = URLSessionConfiguration.ephemeral\n#endif\n']] },
);

// (g) The map's names, resources, host and location (M3 2.4), from step 3a2.
const MAP_STYLES_FILE = `${MAP_DIR}MapStyles.swift`;
const MAP_CHROME = `${MAP_DIR}MapChrome.swift`;
const MAP_HOST_FILE = `${MAP_DIR}MapHost.swift`;
const mapNames = (...lines) => `enum MapNames {\n${lines.map((line) => `    ${line}`).join('\n')}\n}\n`;
SAMPLES.push(
  { name: 'a literal in MapNames.swift that is in neither style', rules: ['map.names'], files: [[MAP_NAMES, mapNames('static let glow = "school-glow"')]] },
  { name: 'an interpolated literal in MapNames.swift', rules: ['map.names'], files: [[MAP_NAMES, mapNames('static func style(_ look: String) -> String {', '    "Styles/\\(look).json"', '}')]] },
  { name: '"Styles/dusk.json" in MapNames.swift: no committed file has that path', rules: ['map.names'], files: [[MAP_NAMES, mapNames('static let duskStyle = "Styles/dusk.json"')]] },
  { name: '"MapHost.swift" in MapNames.swift: a committed file, but not under Map/Styles/, Map/Fonts/ or Map/Glow/', rules: ['map.names'], files: [[MAP_NAMES, mapNames('static let host = "MapHost.swift"')], [MAP_HOST_FILE, '#if DEBUG\nstruct MapHost {\n}\n#endif\n']] },
  { name: '"glow_dusk_fragment" in MapNames.swift: no program of the shaders has that name', rules: ['map.names'], files: [[MAP_NAMES, mapNames('static let dusk = "glow_dusk_fragment"')]] },
  { name: 'Bundle.module in Map/MapStyles.swift', rules: ['map.resources', 'view.device'], files: [[MAP_STYLES_FILE, 'import Foundation\nenum MapStyles {\n    static let folder = Bundle.module.resourceURL\n}\n']] },
  { name: 'FileManager.default in Map/MapResources.swift', rules: ['map.resources', 'view.device'], files: [[MAP_RESOURCES, 'import Foundation\nenum MapResources {\n    static let files = FileManager.default\n}\n']] },
  { name: 'String(contentsOf: url, encoding: .utf8) in Map/MapStyles.swift (the one form, in the wrong file)', rules: ['map.resources', 'words.system'], files: [[MAP_STYLES_FILE, 'import Foundation\nenum MapStyles {\n    static func text(_ url: URL) -> String? {\n        try? String(contentsOf: url, encoding: .utf8)\n    }\n}\n']] },
  { name: 'String(describing: text) in Map/MapResources.swift (another String( in the right file)', rules: ['map.resources', 'words.system'], files: [[MAP_RESOURCES, 'import Foundation\nenum MapResources {\n    static func said(_ text: Int) -> String {\n        String(describing: text)\n    }\n}\n']] },
  { name: 'MapHost( in Shell/RootView.swift outside #if DEBUG', rules: ['map.host'], files: [[ROOT_VIEW, 'import SwiftUI\nstruct RootView: View {\n    var body: some View {\n        ZStack {\n            MapHost(sources: sources)\n        }\n    }\n}\n']] },
  { name: 'MapHost( in the #else of an #if DEBUG in Shell/RootView.swift', rules: ['map.host'], files: [[ROOT_VIEW, 'import SwiftUI\nstruct RootView: View {\n    var body: some View {\n        ZStack {\n            #if DEBUG\n            Color.clear\n            #else\n            MapHost(sources: sources)\n            #endif\n        }\n    }\n}\n']] },
  { name: 'MapHost( in Map/MapChrome.swift outside #if DEBUG', rules: ['map.host'], files: [[MAP_CHROME, 'import SwiftUI\nstruct MapChrome: View {\n    var body: some View {\n        MapHost(sources: sources)\n    }\n}\n']] },
  { name: 'a second map view in Map/MapHost.swift', rules: ['map.host'], files: [[MAP_HOST, MAP_HOST_CLEAN.replace('    }\n}\n', '    }\n    func other(_ text: String) -> SnowlightMapView {\n        SnowlightMapView(frame: CGRect.zero, styleJSON: text)\n    }\n}\n')]] },
  { name: 'SnowlightMapView( in Map/MapChrome.swift', rules: ['map.host'], files: [[MAP_CHROME, 'import SwiftUI\nfunc made(_ text: String) -> SnowlightMapView {\n    SnowlightMapView(frame: CGRect.zero, styleJSON: text)\n}\n']] },
  { name: 'a second map host in Map/MapFeed.swift', rules: ['map.host'], files: [[MAP_FEED, MAP_FEED_CLEAN.replace('    func start', '    let second = MapHost(sources: sources)\n    func start')]] },
  { name: 'the map feed started on every launch', rules: ['map.host'], files: [[ROOT_VIEW, 'import SwiftUI\nstruct RootView: View {\n    func show() {\n        maps.start(site: site, school: live)\n    }\n}\n']] },
  { name: 'the map feed started in another view', rules: ['map.host'], files: [[VIEW, view('if RootView.readsLive, schools.chosen.home != nil || readsCountry {\n        maps.start(site: site, school: live)\n    }')]] },
  { name: 'another host for the street tiles in Map/MapNames.swift', rules: ['map.address'], files: [[MAP_NAMES, mapNames('static let streets = "https://tiles.example.com/planet"')]] },
  { name: 'the tiles address moved on the site', rules: ['map.address'], files: [['web/src/map/basemap/openfreemap.ts', "const TILEJSON_URL = 'https://tiles.example.com/planet';\n"]] },
  { name: 'an address in Map/MapStyles.swift', rules: ['words.literal', 'view.network'], files: [[MAP_STYLES_FILE, 'enum MapStyles {\n    static let streets = "https://tiles.openfreemap.org/planet"\n}\n']] },
  { name: 'a URL made of other text in Map/MapResources.swift', rules: ['map.resources'], files: [[MAP_RESOURCES, 'import Foundation\nenum MapResources {\n    static func link(_ address: String) -> URL? {\n        URL(string: address + path)\n    }\n}\n']] },
  { name: 'a cookie store given to the map engine', rules: ['map.engine'], files: [[MAP_ENGINE, MAP_ENGINE_CLEAN.replace('configuration.httpCookieStorage = nil', 'configuration.httpCookieStorage = HTTPCookieStorage.shared')]] },
  { name: "the phone's name sent by the map engine", rules: ['map.engine'], files: [[MAP_ENGINE, MAP_ENGINE_CLEAN.replace('"User-Agent": "Snowlight"', '"User-Agent": phone')]] },
  { name: 'another session made in Map/MapEngine.swift', rules: ['map.engine'], files: [[MAP_ENGINE, MAP_ENGINE_CLEAN.replace('        return true', '        let other = URLSession(configuration: configuration)\n        return true')]] },
  { name: "a delegate of the map engine's that nothing keeps", rules: ['map.engine'], files: [[MAP_ENGINE, MAP_ENGINE_CLEAN.replace('delegate = MapEngine.plain', 'delegate = PlainRanges()')]] },
  { name: 'the map engine with no delegate', rules: ['map.engine'], files: [[MAP_ENGINE, MAP_ENGINE_CLEAN.replace('MLNNetworkConfiguration.sharedManager.delegate = MapEngine.plain', '')]] },
  { name: 'a piece of a file that the map engine lets come zipped', rules: ['map.engine'], files: [[MAP_ENGINE, MAP_ENGINE_CLEAN.replace('request.setValue("identity", forHTTPHeaderField: "Accept-Encoding")\n', '')]] },
  { name: 'every request of the map engine asked for unzipped', rules: ['map.engine'], files: [[MAP_ENGINE, MAP_ENGINE_CLEAN.replace('else {\nreturn request\n}', 'else {\nrequest.setValue("identity", forHTTPHeaderField: "Accept-Encoding")\nreturn request\n}')]] },
  { name: "every request of the map engine asked for unzipped, the header's line there once", rules: ['map.engine'], files: [[MAP_ENGINE, MAP_ENGINE_CLEAN.replace('else {\nreturn request\n}\nrequest.setValue("identity", forHTTPHeaderField: "Accept-Encoding")', 'else {\nreturn plain(request)\n}\nrequest.setValue("identity", forHTTPHeaderField: "Accept-Encoding")')]] },
  { name: "the engine's settings in Map/MapFeed.swift", rules: ['view.network'], files: [[MAP_FEED, MAP_FEED_CLEAN.replace('    func start', '    let settings = URLSessionConfiguration.default\n    func start')]] },
  { name: 'drawnString in Map/SnowlightMapView.swift', rules: ['words.drawn'], files: [[MAP_VIEW_FILE, 'import MapLibre\nfinal class SnowlightMapView: MLNMapView {\n    func name(_ text: ShownText) {\n        accessibilityLabel = text.drawnString\n    }\n}\n']] },
  { name: 'map.showsUserLocation = true in Map/MapHost.swift', rules: ['map.location'], files: [[MAP_HOST_FILE, '#if DEBUG\nimport MapLibre\nfunc set(_ map: SnowlightMapView) {\n    map.showsUserLocation = true\n}\n#endif\n']] },
  { name: 'map.locationManager = nil in Map/SnowlightMapView.swift', rules: ['map.location'], files: [[MAP_VIEW_FILE, 'import MapLibre\nfinal class SnowlightMapView: MLNMapView {\n    func set(_ map: SnowlightMapView) {\n        map.locationManager = nil\n    }\n}\n']] },
  { name: 'map.userTrackingMode = .follow in Map/MapHost.swift', rules: ['map.location'], files: [[MAP_HOST_FILE, '#if DEBUG\nimport MapLibre\nfunc set(_ map: SnowlightMapView) {\n    map.userTrackingMode = .follow\n}\n#endif\n']] },
  { name: 'map.setUserTrackingMode(.follow, animated: false, completionHandler: nil) in Map/SnowlightMapView.swift', rules: ['map.location'], files: [[MAP_VIEW_FILE, 'import MapLibre\nfinal class SnowlightMapView: MLNMapView {\n    func set(_ map: SnowlightMapView) {\n        map.setUserTrackingMode(.follow, animated: false, completionHandler: nil)\n    }\n}\n']] },
  { name: 'map.showsUserHeadingIndicator = true in Map/MapHost.swift', rules: ['map.location'], files: [[MAP_HOST_FILE, '#if DEBUG\nimport MapLibre\nfunc set(_ map: SnowlightMapView) {\n    map.showsUserHeadingIndicator = true\n}\n#endif\n']] },
  { name: 'CoreLocation imported in a view', rules: ['map.location'], files: [[VIEW, 'import CoreLocation\nimport SwiftUI\n']], says: 'import CoreLocation: only' },
  { name: 'a location manager made in the tour', rules: ['map.location'], files: [[TOUR, '#if DEBUG\nlet manager = CLLocationManager()\n#endif\n']], says: 'CLLocationManager: only' },
  { name: 'a stream of places in Pick/PhoneLocation.swift', rules: ['map.location'], files: [[PHONE_LOCATION, LOCATION_CLEAN.replace('manager.requestLocation()', 'manager.requestLocation()\n        manager.startUpdatingLocation()')]], says: 'startUpdatingLocation: the phone' },
  { name: 'a second reading in Pick/PhoneLocation.swift', rules: ['map.location'], files: [[PHONE_LOCATION, LOCATION_CLEAN.replace('manager.requestLocation()', 'manager.requestLocation()\n        manager.requestLocation()')]], says: 'once, not 2 times' },
  { name: 'no reading at all in Pick/PhoneLocation.swift', rules: ['map.location'], files: [[PHONE_LOCATION, LOCATION_CLEAN.replace('        manager.requestLocation()\n', '')]], says: 'once, not 0 times' },
  { name: 'the permission for the background in Pick/PhoneLocation.swift', rules: ['map.location'], files: [[PHONE_LOCATION, LOCATION_CLEAN.replace('requestWhenInUseAuthorization', 'requestAlwaysAuthorization')]], says: 'requestAlwaysAuthorization outside its one form' },
  { name: 'the place kept by Pick/PhoneLocation.swift', rules: ['map.location'], files: [[PHONE_LOCATION, LOCATION_CLEAN.replace('        end(with:', '        seen = last.coordinate\n        end(with:')]], says: 'coordinate outside its one form' },
  { name: 'another sentence for location in project.yml', rules: ['map.location'], files: [[PROJECT, PROJECT_CLEAN.replace('is never sent', 'helps us')]], says: "is not the app's one location line" },
  { name: 'the location key for always in project.yml', rules: ['map.location'], files: [[PROJECT, `${PROJECT_CLEAN}  INFOPLIST_KEY_NSLocationAlwaysAndWhenInUseUsageDescription: "x"\n`]], says: "is not the app's one location line" },
  { name: 'the app turned on its side on every iPhone', rules: ['duo.window'], files: [[PROJECT, PROJECT_CLEAN.replace(ORIENTATION_LINE, `${ORIENTATION_LINE} UIInterfaceOrientationLandscapeRight`)]], says: "is not the app's one orientation line" },
  { name: 'no orientation line in project.yml', rules: ['duo.window'], files: [[PROJECT, PROJECT_CLEAN.replace(`  ${ORIENTATION_LINE}\n`, '')]], says: 'is not there once' },
  { name: 'the full screen asked for in project.yml', rules: ['duo.window'], files: [[PROJECT, `${PROJECT_CLEAN}  INFOPLIST_KEY_UIRequiresFullScreen: "YES"\n`]], says: 'draws the app scaled' },
  { name: "no 120 frames a second in the app's Info.plist", rules: ['map.rate'], files: [[APP_PLIST, APP_PLIST_CLEAN.replace('<true/>', '<false/>')]], says: '60 times a second' },
  { name: 'no 120 frames a second with the extensions', rules: ['map.rate'], files: [[CARD_OPENS, CARD_OPENS_CLEAN.replace('<true/>', '<false/>')]], says: '60 times a second' },
  { name: "another key in the app's Info.plist", rules: ['map.rate'], files: [[APP_PLIST, APP_PLIST_CLEAN.replace('<dict>', '<dict>\n\t<key>UIFileSharingEnabled</key>\n\t<true/>')]], says: 'a setting in project.yml' },
  { name: 'no Info.plist in project.yml', rules: ['map.rate'], files: [[PROJECT, PROJECT_CLEAN.replace(`  ${APP_PLIST_LINE}\n`, '')]], says: 'is not there once' },
  { name: "another address than the app's page in Pick/PhoneSettings.swift", rules: ['view.settings'], files: [[PHONE_SETTINGS, SETTINGS_CLEAN.replace('openSettingsURLString', 'openNotificationSettingsURLString')]] },
  { name: "the app asked for its icon in Pick/PhoneSettings.swift", rules: ['view.settings'], files: [[PHONE_SETTINGS, SETTINGS_CLEAN.replace('enum PhoneSettings {\n', 'enum PhoneSettings {\n    static let app = UIApplication.shared\n')]] },
  { name: 'a request made in Pick/PhoneSettings.swift', rules: ['view.network'], files: [[PHONE_SETTINGS, SETTINGS_CLEAN.replace('enum PhoneSettings {\n', 'enum PhoneSettings {\n    static let session = URLSession.shared\n')]] },
  { name: "the app's page in iOS Settings opened from another view", rules: ['view.device', 'view.network'], files: [[VIEW, view('Link(destination: URL(string: UIApplication.openSettingsURLString)!) { }')]] },
  { name: 'no sentence for location in project.yml', rules: ['map.location'], files: [[PROJECT, PROJECT_CLEAN.replace(`  ${LOCATION_SENTENCE}\n`, '')]], says: 'is there 0 times' },
);

// (i) The Lock Screen's widgets (rule widget.lock).
for (const [name, path, clean, old, made, says] of [
  ['a permission asked for by the widgets', WIDGET_PLIST, WIDGET_PLIST_CLEAN, '\t<key>NSExtension</key>', '\t<key>NSLocationWhenInUseUsageDescription</key>\n\t<string>To see</string>\n\t<key>NSExtension</key>', 'asks for no permission'],
  ['an app that says it collects one thing less', `${APP}PrivacyInfo.xcprivacy`, plistOf(PRIVACY_FILES[0][1]), 'NSPrivacyCollectedDataTypeUserID', 'NSPrivacyCollectedDataTypeName', 'what this bundle asks of iOS'],
  ['a privacy manifest that says less', WIDGET_PRIVACY, PRIVACY_CLEAN, '35F9.1', '8FFB.1', 'what this bundle asks of iOS'],
  ["the whole kit in the widgets", WIDGET_PROJECT, WIDGET_PROJECT_CLEAN, '        PRODUCT_NAME: SnowlightWidget\n', '        PRODUCT_NAME: SnowlightWidget\n    dependencies:\n      - package: SnowlightKit\n', "with the map's engine"],
  ['another file taken into the project', WIDGET_PROJECT, WIDGET_PROJECT_CLEAN, '  - project-card.yml\n', '  - project-card.yml\n  - project-other.yml\n', "adds to the app's own target"],
  ['another app group', WIDGET_GROUP, WIDGET_GROUP_CLEAN, 'group.$(SNOWLIGHT_APP_ID)', 'group.com.example.shared', 'not one app group named after the app'],
  ['a second entitlement', WIDGET_GROUP, WIDGET_GROUP_CLEAN, '</dict>', '\t<key>aps-environment</key>\n\t<string>development</string>\n</dict>', 'not one app group named after the app'],
  ["another setting for the app's own target", WIDGET_PROJECT, WIDGET_PROJECT_CLEAN, '  SnowlightWidget:\n', '        SWIFT_ACTIVE_COMPILATION_CONDITIONS: WIDGET\n  SnowlightWidget:\n', "adds to the app's own target"],
  ["another dependency of the app's own target", WIDGET_PROJECT, WIDGET_PROJECT_CLEAN, '      - target: SnowlightWidget\n', '      - target: SnowlightWidget\n      - package: SnowlightKit\n', "adds to the app's own target"],
  ['a setting of the whole project', WIDGET_PROJECT, WIDGET_PROJECT_CLEAN, '        PRODUCT_NAME: SnowlightWidget\n', '        PRODUCT_NAME: SnowlightWidget\nsettings:\n  SWIFT_VERSION: "6.0"\n', 'a setting of the whole project'],
  ["the app's entitlements in project.yml", PROJECT, PROJECT_CLEAN, 'settings:\n', 'settings:\n  CODE_SIGN_ENTITLEMENTS: Widget/AppGroup.entitlements\n', 'the app alone names nothing'],
]) {
  if (!clean.includes(old)) throw new Error(`check-ios: the clean sample of ${path} has no "${old}"`);
  SAMPLES.push({ name, rules: ['widget.lock'], says, files: [[path, clean.replace(old, () => made)]] });
}
SAMPLES.push(
  { name: "another file in the widget's folder", rules: ['widget.lock'], files: [[`${WIDGET_DIR}Closings.swift`, 'import SwiftUI\n']] },
  { name: 'an entitlements file of the app alone', rules: ['widget.lock'], files: [['ios/App/Snowlight.entitlements', WIDGET_GROUP_CLEAN]] },
  { name: "words of the widgets' own", rules: ['words.text', 'words.literal'], files: [[WIDGET_VIEWS, `${WIDGET_CLEAN.get(WIDGET_VIEWS)}let line = Text("Closed today")\n`]] },
  { name: 'a request made by the widgets', rules: ['view.network'], files: [[WIDGET_READS, `${WIDGET_CLEAN.get(WIDGET_READS)}let session = URLSession.shared\n`]] },
  { name: 'the clock read by the widgets', rules: ['view.device'], files: [[WIDGET_LOCK, `${WIDGET_CLEAN.get(WIDGET_LOCK)}let now = Date.now\n`]] },
  { name: 'a store kept by the widgets', rules: ['view.device'], files: [[WIDGET_READS, `${WIDGET_CLEAN.get(WIDGET_READS)}let kept = UserDefaults.standard\n`]] },
  { name: 'a second reader in the widgets', rules: ['net.caller'], files: [[WIDGET_READS, `${WIDGET_CLEAN.get(WIDGET_READS)}@MainActor let other = LiveSchool(site: SiteFetcher())\n`]] },
  { name: "the Home Screen's pictures used by a view", rules: ['widget.lock'], files: [[VIEW, view('let picture = NightFiles.folder')]] },
  { name: 'another style by address in the picture maker', rules: ['map.view'], files: [[NIGHT_PICTURES, `${WIDGET_CLEAN.get(NIGHT_PICTURES)}let other = MLNMapSnapshotOptions(styleURL: address, camera: camera, size: size)\n`]] },
  { name: "another word in the app's list than the widget's editor says", rules: ['widget.lock'], files: [[APP_WORDS_SWIFT, `${appWords('My School', 'Call it')}enum Other {\n    static let nightSchool = ShownText("Building")\n}\n`]] },
  { name: "a word of the looks' own", rules: ['words.literal'], files: [[WIDGET_LOOKS, `${WIDGET_CLEAN.get(WIDGET_LOOKS)}let line = "Closed today"\n`]] },
  { name: "a word of the snow hill's own", rules: ['words.literal'], files: [[WIDGET_HILL, `${WIDGET_CLEAN.get(WIDGET_HILL)}let line = "Closed today"\n`]] },
  { name: "a word of the Home Screen widget's own", rules: ['words.literal'], files: [[WIDGET_HOME, `${WIDGET_CLEAN.get(WIDGET_HOME)}let line = "Closed today"\n`]] },
  { name: "another file read beside the night map's", rules: ['view.device'], files: [[NIGHT_FILES, `${WIDGET_CLEAN.get(NIGHT_FILES)}let home = FileManager.default.homeDirectoryForCurrentUser\n`]] },
  { name: 'the shared folder used by a view', rules: ['widget.lock'], files: [[VIEW, view('let folder = SharedPlace.home()')]] },
  { name: 'the live card with another target after it', rules: ['card.extension'], files: [[CARD_PROJECT, `${CARD_PROJECT_CLEAN}  Other:\n    type: app-extension\n`]] },
  { name: 'the widget told to draw again by a view', rules: ['widget.lock'], files: [[VIEW, 'import SwiftUI\nimport WidgetKit\nfunc again() {\n    WidgetCenter.shared.reloadAllTimelines()\n}\n']] },
);

// (g) The profile inside the app and the one notice (rule phone.install; lead R39): each form of
// Shell/ThisInstall.swift broken, then the same asked for anywhere else.
const install = (old, made) => {
  if (!THIS_INSTALL_CLEAN.includes(old)) throw new Error(`check-ios: Shell/ThisInstall.swift's clean sample has no "${old}"`);
  return THIS_INSTALL_CLEAN.replace(old, made);
};
for (const [name, old, made, says] of [
  ['another file of the app read', 'forResource: "embedded", withExtension: "mobileprovision"', 'forResource: "Info", withExtension: "plist"', 'the profile inside the app'],
  ["the app's identifier read", '    private static var hours24', '    static let id = Bundle.main.bundleIdentifier\n    private static var hours24', 'Bundle outside its one form'],
  ["the profile's bytes kept", '        return InstallEnd(profile: bytes)\n', '        kept = bytes\n        return InstallEnd(profile: bytes)\n', "the profile's bytes, handed to"],
  ["the phone's language read", 'Locale.autoupdatingCurrent.hourCycle', 'Locale.autoupdatingCurrent.hourCycle; let said = Locale.autoupdatingCurrent.language', 'autoupdatingCurrent outside its one form'],
  ['a notice that repeats', 'repeats: false', 'repeats: true', 'one notice that does not repeat'],
  ['a second notice', '        try? await notices.add(request)\n', '        try? await notices.add(request)\n        try? await notices.add(UNNotificationRequest(identifier: "install.end", content: content, trigger: nil))\n', 'one request, by the one name'],
  ['a notice for a clock time every day', '        let request =', '        let other = UNCalendarNotificationTrigger(dateMatching: parts, repeats: true)\n        let request =', 'UNCalendarNotificationTrigger outside its one form'],
  ['other words in the notice', 'InstallEnd.notice)', 'closed)', "the notice's one line"],
  ['the question asked with no tap', '    static let shared = ThisInstall()\n', '    static let shared = ThisInstall()\n    init() {\n        Task { _ = await isAllowed() }\n    }\n', 'that question asked by the button alone'],
  ['a notice shown for this very copy taken away', 'if end?.remindsIn(ThisInstall.clock()) != nil {', 'if end != nil {', 'a notice already shown taken away only while'],
  ['every notice the phone has shown taken away', 'notices.removeDeliveredNotifications(withIdentifiers: [ThisInstall.notice])', 'notices.removeAllDeliveredNotifications()', 'removeAllDelivered'],
  ['a notice that breaks through a Focus', '[.alert, .sound]', '[.alert, .sound, .criticalAlert]', 'the one question iOS asks'],
]) {
  SAMPLES.push({ name: `${name}, in Shell/ThisInstall.swift`, rules: ['phone.install'], says, files: [[THIS_INSTALL, install(old, made)]] });
}
SAMPLES.push(
  { name: 'another name in Shell/ThisInstall.swift', rules: ['words.literal'], files: [[THIS_INSTALL, install('"install.end"', '"Closed today"')]] },
  { name: 'the clock, in Shell/ThisInstall.swift', rules: ['view.device'], files: [[THIS_INSTALL, install('    private static var hours24', '    static let now = Date()\n    private static var hours24')]] },
  { name: "the phone's zone, in Shell/ThisInstall.swift", rules: ['view.device', 'phone.install'], files: [[THIS_INSTALL, install('    private static var hours24', '    static let zone = TimeZone.autoupdatingCurrent\n    private static var hours24')]] },
  { name: 'a request, in Shell/ThisInstall.swift', rules: ['view.network'], files: [[THIS_INSTALL, install('        try? await notices.add(request)\n', '        try? await notices.add(request)\n        URLSession.shared.dataTask(with: place).resume()\n')]] },
  { name: 'a notice made in a view', rules: ['phone.install', 'view.device'], files: [[VIEW, view('let phone = UNUserNotificationCenter.current()')]] },
  { name: "the framework of notices imported in Net/", rules: ['phone.install', 'net.import'], files: [[`${NET_DIR}Sample.swift`, 'import Foundation\nimport UserNotifications\n']] },
  { name: 'a notice made in the debug tour', rules: ['phone.install'], files: [[TOUR, '#if DEBUG\nlet phone = UNUserNotificationCenter.current()\n#endif\n']] },
  { name: "a notice from a server asked for in the app", rules: ['phone.install'], files: [['ios/App/Sample.swift', 'import SnowlightKit\nfunc ask(_ app: Any) {\n    app.registerForRemoteNotifications()\n}\n']] },
  { name: 'a notice given words of another kind in Shell/Shown.swift', rules: ['phone.install'], files: [[SHOWN, 'import SwiftUI\nimport UserNotifications\nfunc give(_ closed: ShownText, to content: UNMutableNotificationContent) {\n    content.body = closed.drawnString\n}\n']] },
  { name: 'the profile read in the debug tour', rules: ['phone.install'], files: [[TOUR, '#if DEBUG\nlet place = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision")\n#endif\n']] },
);
// (c) Route step 3: the kit's Net/ folder and the site's files it is held to.
const NET_OTHER = `${NET_DIR}Sample.swift`;
/** The clean live fetcher with one change; a change that finds nothing to change is the guard's own failure. */
const fetcher = (old, made) => {
  if (!LIVE_FETCHER_CLEAN.includes(old)) throw new Error(`check-ios: the live fetcher's clean sample has no "${old}"`);
  return LIVE_FETCHER_CLEAN.replace(old, made);
};
/** The clean live fetcher with several changes, made in turn, each the same way. */
const fetcherWith = (...changes) => changes.reduce((text, [old, made]) => {
  if (!text.includes(old)) throw new Error(`check-ios: the live fetcher's sample has no "${old}"`);
  return text.replace(old, made);
}, LIVE_FETCHER_CLEAN);
/** The clean device clock with one change, the same way. */
const clock = (old, made) => {
  if (!DEVICE_CLOCK_CLEAN.includes(old)) throw new Error(`check-ios: the device clock's clean sample has no "${old}"`);
  return DEVICE_CLOCK_CLEAN.replace(old, made);
};
const ADDRESS = 'https://viaate.github.io/snowlight-live/v1/live/closings.json';
SAMPLES.push(
  { name: 'Date.now in Net/DeviceClock.swift', rules: ['device.clock'], files: [[DEVICE_CLOCK, clock('Date().timeIntervalSince1970', 'Date.now.timeIntervalSince1970')]] },
  { name: 'TimeZone.current in Net/DeviceClock.swift', rules: ['device.clock'], files: [[DEVICE_CLOCK, clock('TimeZone.autoupdatingCurrent', 'TimeZone.current')]] },
  { name: "the zone's abbreviation in Net/DeviceClock.swift", rules: ['device.clock'], files: [[DEVICE_CLOCK, clock('TimeZone.autoupdatingCurrent.identifier.utf8', 'TimeZone.autoupdatingCurrent.abbreviation()?.utf8 ?? "".utf8')]] },
  { name: "the phone's languages in Net/DeviceClock.swift", rules: ['device.clock'], files: [[DEVICE_CLOCK, clock('    static func zone() -> Data {', '    static func languages() -> Int {\n        Locale.preferredLanguages.count\n    }\n    static func zone() -> Data {')]] },
  { name: 'a system clock in Net/DeviceClock.swift', rules: ['device.clock'], files: [[DEVICE_CLOCK, clock('ProcessInfo.processInfo.systemUptime', 'Double(ContinuousClock().now.hashValue)')]] },
  { name: "DeviceClock's own form in another kit file", rules: ['view.device'], files: [[VIEW, view('Color.clear.id(Date().timeIntervalSince1970)')]] },
  { name: 'the network in Net/DeviceClock.swift', rules: ['view.network'], files: [[DEVICE_CLOCK, clock('enum DeviceClock {', 'enum DeviceClock {\n    static let session = URLSession(configuration: URLSessionConfiguration.ephemeral)')]] },
  { name: 'a session in another file of Net/', rules: ['view.network'], files: [[NET_OTHER, 'import Foundation\nenum Other {\n    static let session = URLSession(configuration: URLSessionConfiguration.ephemeral)\n}\n']] },
  { name: "a live address in a view", rules: ['view.network'], files: [[VIEW, view(`Color.clear.id("${ADDRESS}")`)]] },
  { name: 'the first live address in Net/LiveFetcher.swift', rules: ['net.address', 'net.literal'], files: [[LIVE_FETCHER, fetcher('        let asked = request\n', `        let other = "${ADDRESS}"\n        let asked = request\n`)]] },
  { name: "the site's second live root in Net/LiveFetcher.swift", rules: ['net.address', 'net.literal'], files: [[LIVE_FETCHER, fetcher('        let asked = request\n', `        let other = "${LIVE_SECOND_ROOT}live/closings.json"\n        let asked = request\n`)]] },
  { name: 'another host in Net/LiveFetcher.swift', rules: ['net.address', 'net.literal'], files: [[LIVE_FETCHER, fetcher('        let asked = request\n', '        let other = "https://snowlightmap.com/data/live/closings.json"\n        let asked = request\n')]] },
  { name: 'a URL made from a value in Net/LiveFetcher.swift', rules: ['net.fetch', 'view.network', 'view.device'], files: [[LIVE_FETCHER, fetcher('let address = file.address', 'let address = URL(string: held?.value ?? "en") ?? file.address')]] },
  { name: 'URL(fileURLWithPath:) in Net/LiveFetcher.swift', rules: ['net.fetch', 'net.literal', 'view.device'], files: [[LIVE_FETCHER, fetcher('    func read(_ file', '    let folder = URL(fileURLWithPath: "/tmp")\n    func read(_ file')]] },
  { name: 'a live address with a path put after it', rules: ['net.fetch'], files: [[LIVE_FETCHER, fetcher('let address = file.address', 'let address = file.address.appendingPathComponent(held?.value ?? "en")')]] },
  { name: "the phone's model sent as a header", rules: ['net.literal'], files: [[LIVE_FETCHER, fetcher('        let asked = request\n', '        request.setValue("iPhone19,4", forHTTPHeaderField: "X-Phone")\n        let asked = request\n')]] },
  { name: 'a header with a value put in', rules: ['net.literal'], files: [[LIVE_FETCHER, fetcher('        request.setValue("Snowlight", forHTTPHeaderField: "User-Agent")\n', '        request.setValue("Snowlight \\(held?.value ?? "en")", forHTTPHeaderField: "User-Agent")\n')]] },
  { name: 'a POST', rules: ['net.fetch', 'net.literal'], files: [[LIVE_FETCHER, fetcher('        request.httpShouldHandleCookies = false\n', '        request.httpShouldHandleCookies = false\n        request.httpMethod = "POST"\n')]] },
  { name: 'cookies accepted', rules: ['net.fetch'], files: [[LIVE_FETCHER, fetcher('httpCookieAcceptPolicy = .never', 'httpCookieAcceptPolicy = .always')]] },
  { name: "String( in Net/LiveFetcher.swift outside the fetcher's tag", rules: ['words.system'], files: [[LIVE_FETCHER, fetcher('        let asked = request\n', '        let said = String(data: body, encoding: .utf8)\n        let asked = request\n')]] },
  { name: 'print in Net/LiveFetcher.swift', rules: ['net.log'], files: [[LIVE_FETCHER, fetcher('            let tag = answer.value', '            print(answer.statusCode)\n            let tag = answer.value')]] },
  { name: "the tour's log in Net/LiveFetcher.swift", rules: ['net.log'], files: [[LIVE_FETCHER, fetcher('            let tag = answer.value', '            Tour.note(answer.statusCode)\n            let tag = answer.value')]] },
  { name: 'NSLog in Net/DeviceClock.swift', rules: ['net.log'], files: [[DEVICE_CLOCK, clock('    static func zone() -> Data {\n', '    static func zone() -> Data {\n        NSLog(TimeZone.autoupdatingCurrent.identifier)\n')]] },
  { name: 'a Logger in another file of Net/', rules: ['net.log'], files: [[NET_OTHER, 'import os\nenum Other {\n    static let log = Logger()\n}\n']] },
  { name: 'the standard error stream in Net/', rules: ['net.log'], files: [[NET_OTHER, 'import Foundation\nenum Other {\n    static func say(_ bytes: Data) {\n        FileHandle.standardError.write(bytes)\n    }\n}\n']] },
  { name: "another live root in the site's build", rules: ['net.site'], files: [[SITE_LIVE.preview, PREVIEW_CLEAN.replace(LIVE_ROOT, 'https://example.github.io/live/v2/')]] },
  { name: "another second live root in the site's build", rules: ['net.site'], files: [[SITE_LIVE.preview, PREVIEW_CLEAN.replace(LIVE_SECOND_ROOT, 'https://status.example.com/api/live/v1/')]] },
  { name: "no second live root in the site's build", rules: ['net.site'], files: [[SITE_LIVE.preview, PREVIEW_CLEAN.replace(/^ *VITE_SNOWLIGHT_LIVE_FALLBACK.*\n/m, '')]] },
  { name: "no site build to read the live root from", rules: ['net.site'], files: [[SITE_LIVE.preview, null]] },
  { name: 'a fourth live file the site\'s page reads', rules: ['net.site'], files: [[SITE_LIVE.files, FILES_TS_CLEAN.replace('  PUBLISHED_PATHS.liveSeason,\n', '  PUBLISHED_PATHS.liveSeason,\n  PUBLISHED_PATHS.covered,\n')]] },
  { name: "a day's file moved on the site", rules: ['net.site'], files: [[SITE_LIVE.generated, GENERATED_CLEAN.replace('live/days/{id}.json', 'live/days/v2/{id}.json')]] },
  { name: "no day's file on the site", rules: ['net.site'], files: [[SITE_LIVE.generated, GENERATED_CLEAN.replace(/^ *liveDay.*\n/m, '')]] },
  { name: "a day's file the second root does not serve", rules: ['net.site'], files: [[SITE_LIVE.proxy, PROXY_CLEAN.replace(String.raw`live\/days\/\d{4}-\d{2}-\d{2}\.json|`, '')]] },
  { name: "the site's habit files at another place", rules: ['net.site'], files: [[SITE_LIVE.generated, GENERATED_CLEAN.replace('predictions/habits/{id}.json', 'predictions/habit/{id}.json')]] },
  { name: 'a second live root that serves no standing file', rules: ['net.site'], files: [[SITE_LIVE.proxy, PROXY_CLEAN.replace('standing', 'stands')]] },
  { name: 'another number of parts on the site', rules: ['net.site'], files: [[SITE_LIVE.parts, PARTS_CLEAN.replace(`= ${LIVE_PARTS};`, '= 131;')]] },
  { name: "a part's path moved on the site", rules: ['net.site'], files: [[SITE_LIVE.parts, PARTS_CLEAN.replace('predictions/parts/', 'predictions/cut/')]] },
  { name: "no second root's list to read", rules: ['net.site'], files: [[SITE_LIVE.proxy, null]] },
  { name: 'the predictions file moved on the site', rules: ['net.site'], files: [[SITE_LIVE.generated, GENERATED_CLEAN.replace("predictions: 'predictions/latest.json'", "predictions: 'predictions/latest-v2.json'")]] },
  { name: "the closings file's own name moved on the site", rules: ['net.site'], files: [[SITE_LIVE.config, "export const LIVE_CLOSINGS_PATH = 'live/closings-v2.json';\n"]] },
);
SAMPLES.push(
  { name: 'SwiftUI imported in another file of Net/', rules: ['net.import'], files: [[NET_OTHER, 'import SwiftUI\nenum Other {\n}\n']] },
  { name: 'UIKit imported in Net/DeviceClock.swift', rules: ['net.import'], files: [[DEVICE_CLOCK, clock('import Foundation\n', 'import Foundation\nimport UIKit\n')]] },
  { name: 'Network imported with an attribute in Net/LiveFetcher.swift', rules: ['net.import'], files: [[LIVE_FETCHER, fetcher('import Foundation\n', 'import Foundation\n@preconcurrency import Network\n')]] },
  { name: 'one type of SwiftUI imported in Net/', rules: ['net.import'], files: [[NET_OTHER, 'import struct SwiftUI.Color\nenum Other {\n}\n']] },
  { name: 'SwiftUI imported on the line that imports Foundation, in Net/DeviceClock.swift', rules: ['net.import'], files: [[DEVICE_CLOCK, clock('import Foundation\n', 'import Foundation; import SwiftUI\n')]] },
);
// (c) The one file of SnowlightCore that makes an address, with one change (rule core.address).
const siteFiles = (old, made) => {
  if (!SITE_FILES_CLEAN.includes(old)) throw new Error(`check-ios: the site files' clean sample has no "${old}"`);
  return SITE_FILES_CLEAN.replace(old, made);
};
SAMPLES.push(
  { name: "another host in Files/SiteFiles.swift", rules: ['core.address'], files: [[SITE_FILES, siteFiles('https://snowlightmap.com/data/', 'https://example.com/data/')]] },
  { name: "the site's root in Files/SiteFiles.swift", rules: ['core.address'], files: [[SITE_FILES, siteFiles('https://snowlightmap.com/data/', 'https://snowlightmap.com/')]] },
  { name: 'a second address in Files/SiteFiles.swift', rules: ['core.address'], files: [[SITE_FILES, siteFiles('public struct', 'private let other = "https://status.snowlightmap.com/"\npublic struct')]] },
  { name: 'a URL made from a path alone in Files/SiteFiles.swift', rules: ['core.address'], files: [[SITE_FILES, siteFiles('URL(string: siteDataFolder + path)', 'URL(string: path)')]] },
  { name: 'a second URL made in Files/SiteFiles.swift', rules: ['core.address'], files: [[SITE_FILES, siteFiles('        self.address = address\n', '        self.address = URL(string: siteDataFolder + path) ?? address\n')]] },
  { name: 'a live root in Files/SiteFiles.swift', rules: ['core.address'], files: [[SITE_FILES, siteFiles('public struct', `private let other = "${LIVE_SECOND_ROOT}"\npublic struct`)]] },
  { name: 'a live root in another file of SnowlightCore', rules: ['core.network'], files: [[CORE_STATE, `let other = "${LIVE_SECOND_ROOT}"\n`]] },
  { name: 'a session in Files/SiteFiles.swift', rules: ['core.network'], files: [[SITE_FILES, siteFiles('        self.address = address\n', '        self.address = address\n        URLSession.shared.dataTask(with: address).resume()\n')]] },
  { name: "the site's data folder in another file of SnowlightCore", rules: ['core.network'], files: [[CORE_FILE, core('let root = "https://snowlightmap.com/data/"')]] },
);
// (c) The live fetcher is named in its own file and in Net/LiveSchool.swift alone, not in another
// file of Net/ or a debug tour file (rule net.caller).
SAMPLES.push(
  { name: 'the live fetcher made in a view', rules: ['net.caller'], files: [[VIEW, view('let fetcher = LiveFetcher()')]] },
  { name: 'the live fetcher named in the app', rules: ['net.caller'], files: [['ios/App/Sample.swift', 'import SnowlightKit\nlet reader: LiveFetcher? = nil\n']] },
  { name: 'the live fetcher given another name in another file of Net/', rules: ['net.caller'], files: [[NET_OTHER, 'enum Other {\n    typealias Reader = LiveFetcher\n}\n']] },
  { name: 'the live fetcher made in Net/DeviceClock.swift', rules: ['net.caller'], files: [[DEVICE_CLOCK, clock('enum DeviceClock {\n', 'enum DeviceClock {\n    static let reader = LiveFetcher()\n')]] },
  { name: 'the live fetcher made and read in a debug tour file', rules: ['net.caller'], files: [[`${TOUR_DIR}TourReadProbe.swift`, '#if DEBUG\nimport Foundation\nlet reader = LiveFetcher()\nfunc probe() async {\n    _ = await reader.read(.closings, within: 20, tag: nil)\n}\n#endif\n']] },
  { name: 'the live fetcher given another name in a debug tour file', rules: ['net.caller'], files: [[`${TOUR_DIR}TourReadProbe.swift`, '#if DEBUG\ntypealias TourReader = LiveFetcher\n#endif\n']] },
);
// (c) Route step 11: who makes, starts and names the readers; the site's fetcher; the network's word.
/** A clean sample with one change; a change that finds nothing to change is the guard's own failure. */
const altered = (clean, old, made) => {
  if (!clean.includes(old)) throw new Error(`check-ios: a clean sample has no "${old}"`);
  return clean.replace(old, made);
};
// (a) The App Store's workflow (rule workflow.store) and what it alone may do.
for (const [name, old, made, rules] of [
  ['on every branch', '    branches:\n      - release/ios\n', '', ['workflow.store']],
  ['on another branch too', '      - release/ios\n', "      - release/ios\n      - 'side/**'\n", ['workflow.store']],
  ['on a pull request too', 'on:\n', 'on:\n  pull_request:\n', ['workflow.store']],
  ['with a button', '      - release/ios\n', '      - release/ios\n  workflow_dispatch:\n', ['workflow.store']],
  ['with a second list of triggers', 'jobs:\n', 'on: [push, pull_request]\njobs:\n', ['workflow.store']],
  ['with a second list of triggers, quoted', 'jobs:\n', '"on": [push, pull_request]\njobs:\n', ['workflow.store']],
  ['in any repository', "github.repository == 'viaate/jsalcards' && ", '', ['workflow.store', 'workflow.secrets']],
  ['without a look at the values', "    if: needs.look.outputs.ready == 'yes'\n", '', ['workflow.store']],
  ['a value shown', 'HAS_APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID != \'\' }}', 'HAS_APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}', ['workflow.store', 'workflow.secrets']],
  ['a fifth secret', '          APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}\n', '          APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}\n          OTHER: ${{ secrets.OTHER }}\n', ['workflow.store', 'workflow.secrets']],
  ['a secret in another step', '      - run: bash ios/tools/store.sh archive\n', '      - run: bash ios/tools/store.sh archive\n        env:\n          KEY: ${{ secrets.APP_STORE_KEY_P8 }}\n', ['workflow.secrets']],
  ['a secret for the whole workflow', 'jobs:\n', 'env:\n  KEY: ${{ secrets.APP_STORE_KEY_P8 }}\njobs:\n', ['workflow.store', 'workflow.secrets']],
  ['a second upload', '      - run: bash ios/tools/store.sh archive\n', '      - run: bash ios/tools/store.sh upload\n', ['workflow.signing']],
  ['the script by a name in a value', 'store.sh archive\n', 'store.sh "$WHAT"\n', ['workflow.signing']],
  ['an artifact', '      - uses: actions/checkout@v7\n', '      - uses: actions/upload-artifact@v7\n', ['workflow.store']],
  ['the key left behind', '        if: always()\n', '', ['workflow.store']],
  ['a step after the last', 'store.sh clean\n', 'store.sh clean\n      - run: echo more\n', ['workflow.store']],
  ['a word more in the signing step', 'store.sh upload\n', 'store.sh upload\n        shell: bash -x {0}\n', ['workflow.store']],
  ['a third job', 'jobs:\n', 'jobs:\n  more:\n    runs-on: macos-26\n', ['workflow.store']],
  ['an upload stopped halfway', 'cancel-in-progress: false', 'cancel-in-progress: true', ['workflow.store']],
]) {
  SAMPLES.push({ name: `the App Store's workflow, ${name}`, rules, files: [[STORE_WORKFLOW, altered(STORE_CLEAN, old, made)]] });
}
for (const [name, line] of [
  ["one of the App Store's secrets", '${{ secrets.APP_STORE_KEY_P8 }}'],
  ['the team id, in small letters', '${{ secrets.apple_team_id }}'],
  ['every secret at once', '${{ toJSON(secrets) }}'],
  ['a secret by a name worked out', "${{ secrets[format('APP_STORE_{0}', 'KEY_P8')] }}"],
]) {
  SAMPLES.push({ name: `${name} in a workflow of the site`, rules: ['workflow.store'], files: [[`${WORKFLOWS}sample.yml`, `on: push\njobs:\n  one:\n    env:\n      KEY: ${line}\n`]] });
}
SAMPLES.push({ name: 'every secret handed on by a workflow of the site', rules: ['workflow.store'], files: [[`${WORKFLOWS}sample.yml`, 'on: push\njobs:\n  one:\n    uses: ./.github/workflows/other.yml\n    secrets: inherit\n']] });
SAMPLES.push(
  { name: 'the upload in another workflow', rules: ['workflow.signing'], files: [[WORKFLOW, workflow({ run: 'bash ios/tools/store.sh upload' })]] },
  { name: "the App Store's script asked to register a phone", rules: ['signing.build'], files: [[STORE_SCRIPT_PATH, 'xcodebuild -exportArchive -allowProvisioningDeviceRegistration\n']] },
  { name: 'a phone in the list of a made-up profile', rules: ['signing.profile'], files: [[`${TOUR_DIR}TourInstall.swift`, '#if DEBUG\nlet made = "<key>ProvisionedDevices</key><array><string>0</string></array>"\n#endif\n']] },
  { name: 'the key of the phones read in another file', rules: ['signing.profile'], files: [[CORE_STATE, 'let key = "<key>ProvisionedDevices</key>".utf8\n']] },
);
// (c) The site's three pages (rule core.address).
for (const [name, old, made] of [
  ['another address', '"https://snowlightmap.com/?"', '"https://example.com/?"'],
  ['the address without the mark', '"https://snowlightmap.com/?"', '"https://snowlightmap.com/"'],
  ['a page of another name', 'return "how"', 'return "admin"'],
  ['a school in the address', 'sitePageAsked + name)', 'sitePageAsked + name + school)'],
  ['support by another name', 'return "support"', 'return "help"'],
  ["the site's own policy in place of the app's", 'return "app-privacy"', 'return "privacy"'],
  ['a second address', '    private var name', '    public var other: URL? { URL(string: sitePageAsked) }\n    private var name'],
]) {
  SAMPLES.push({ name: `${name} in Files/SitePages.swift`, rules: ['core.address'], files: [[SITE_PAGES, altered(SITE_PAGES_CLEAN, old, made)]] });
}
SAMPLES.push(
  { name: 'a session in Files/SitePages.swift', rules: ['core.network'], files: [[SITE_PAGES, altered(SITE_PAGES_CLEAN, '    private var name', '    static let session = URLSession.shared\n    private var name')]] },
  { name: "a page the site's own list no longer has", rules: ['core.address'], files: [[SITE_PAGES_SITE, LEGAL_TS_CLEAN.replace(", 'how'", '')]], says: "does not have 'how'" },
);
const SHOW_LINE = '            live.show(RootView.readsLive ? schools.chosen.home : nil)\n';
const COUNTRY_LINE = '            live.country(RootView.readsLive && readsCountry, page: opensPage)\n';
SAMPLES.push(
  { name: 'a second live fetcher in Net/LiveSchool.swift', rules: ['net.caller'], files: [[LIVE_SCHOOL, altered(LIVE_SCHOOL_CLEAN, '    init(site', '    private let other = LiveFetcher()\n    init(site')]] },
  { name: 'the site fetcher made in a view', rules: ['net.caller'], files: [[VIEW, view('let site = SiteFetcher()')]] },
  { name: 'a second site fetcher in the root view', rules: ['net.caller'], files: [[ROOT_VIEW, altered(ROOT_VIEW_CLEAN, '        let reader = SiteFetcher()\n', '        let reader = SiteFetcher()\n        let other = SiteFetcher()\n')]] },
  { name: 'the live school made in a view', rules: ['net.caller'], files: [[VIEW, view('let live = LiveSchool(site: site)')]] },
  { name: 'the live school shown a school on every launch', rules: ['net.caller'], files: [[ROOT_VIEW, altered(ROOT_VIEW_CLEAN, SHOW_LINE, '            live.show(schools.chosen.home)\n')]] },
  { name: 'the live school shown a school twice', rules: ['net.caller'], files: [[ROOT_VIEW, altered(ROOT_VIEW_CLEAN, SHOW_LINE, `${SHOW_LINE}${SHOW_LINE}`)]] },
  { name: 'the map feed started with nothing to show', rules: ['map.host'], files: [[ROOT_VIEW, altered(ROOT_VIEW_CLEAN, 'if RootView.readsLive, schools.chosen.home != nil || readsCountry {', 'if RootView.readsLive {')]] },
  { name: "the live school told of the country's map on every launch", rules: ['net.caller'], files: [[ROOT_VIEW, altered(ROOT_VIEW_CLEAN, COUNTRY_LINE, '            live.country(readsCountry, page: opensPage)\n')]] },
  { name: "the live school told of the country's map twice", rules: ['net.caller'], files: [[ROOT_VIEW, altered(ROOT_VIEW_CLEAN, COUNTRY_LINE, `${COUNTRY_LINE}${COUNTRY_LINE}`)]] },
  { name: "the live school shown its school again as the country's map comes", rules: ['net.caller'], files: [[ROOT_VIEW, altered(ROOT_VIEW_CLEAN, '        .onChange(of: scenePhase, initial: true) {', '        .onChange(of: readsCountry) {\n            showSchool()\n        }\n        .onChange(of: scenePhase, initial: true) {')]] },
  { name: "the live school told of the country's map in another view", rules: ['net.caller'], files: [[VIEW, view('live.country(true)')]] },
  { name: 'the live files read with no school and nothing that shows them', rules: ['net.caller'], files: [[ROOT_VIEW, altered(ROOT_VIEW_CLEAN, 'seesCountry || (schools.chosen.hasNone && (opensLink || !showsPick))', 'true')]] },
  { name: 'readsLive true on a launch of the tour', rules: ['net.caller'], files: [[ROOT_VIEW, altered(ROOT_VIEW_CLEAN, 'return TourPlan.ofThisLaunch == nil', 'return true')]] },
  { name: 'the live school shown a school in another view', rules: ['net.caller'], files: [[VIEW, view('live.show(school)')]] },
  { name: 'the live school asked for lost schools in another view', rules: ['net.caller'], files: [[VIEW, view('live.seek([school])')]] },
  { name: 'the live school named in a debug tour file', rules: ['net.caller'], files: [[`${TOUR_DIR}TourReadProbe.swift`, '#if DEBUG\nlet live: LiveSchool? = nil\n#endif\n']] },
  { name: "the other schools' records read in a view", rules: ['net.caller'], files: [[VIEW, view('let records = SchoolRecords()')]] },
  { name: "the other schools' records given another name in the root view", rules: ['net.caller'], files: [[ROOT_VIEW, `${ROOT_VIEW_CLEAN}typealias Others = SchoolRecords\n`]] },
  { name: "the other schools' records read in a debug tour file", rules: ['net.caller'], files: [[`${TOUR_DIR}TourReadProbe.swift`, '#if DEBUG\nlet records = SchoolRecords()\n#endif\n']] },
  { name: "a second reader of the other schools' records in the map feed", rules: ['net.caller'], files: [[MAP_FEED, altered(MAP_FEED_CLEAN, '    func make', '    let more = SchoolRecords()\n    func make')]] },
  { name: "the other schools' records started twice", rules: ['net.caller'], files: [[MAP_FEED, altered(MAP_FEED_CLEAN, '        records.start(site: site)\n', '        records.start(site: site)\n        records.start(site: site)\n')]] },
  { name: "the other schools' records started with another reader", rules: ['net.caller'], files: [[MAP_FEED, altered(MAP_FEED_CLEAN, 'records.start(site: site)', 'records.start(site: other)')]] },
  { name: "the other schools' records' file importing what draws", rules: ['net.import'], files: [[SCHOOL_RECORDS, 'import SnowlightCore\nimport SwiftUI\nfinal class SchoolRecords {\n}\n']] },
  { name: 'the site fetcher made in a debug tour file', rules: ['net.caller'], files: [[`${TOUR_DIR}TourReadProbe.swift`, '#if DEBUG\nlet site = SiteFetcher()\n#endif\n']] },
  { name: "the network's word heard in a debug tour file", rules: ['net.caller'], files: [[`${TOUR_DIR}TourReadProbe.swift`, '#if DEBUG\nlet heard = PhoneOnline.changes()\n#endif\n']] },
  { name: 'an address in Net/SiteFetcher.swift', rules: ['net.address', 'net.literal'], files: [[SITE_FETCHER, altered(SITE_FETCHER_CLEAN, '        let asked = request\n', '        let other = "https://snowlightmap.com/data/files.json"\n        let asked = request\n')]] },
  { name: 'a URL made from text in Net/SiteFetcher.swift', rules: ['net.fetch', 'view.network'], files: [[SITE_FETCHER, altered(SITE_FETCHER_CLEAN, '        let address = file.address\n', '        let address = URL(string: "en") ?? file.address\n')]] },
  { name: 'a header more in Net/SiteFetcher.swift', rules: ['net.fetch', 'net.literal'], files: [[SITE_FETCHER, altered(SITE_FETCHER_CLEAN, '        let asked = request\n', '        request.setValue("1", forHTTPHeaderField: "X-School")\n        let asked = request\n')]] },
  { name: 'print in Net/SiteFetcher.swift', rules: ['net.log'], files: [[SITE_FETCHER, altered(SITE_FETCHER_CLEAN, '        let asked = request\n', '        print(address)\n        let asked = request\n')]] },
  { name: 'SwiftUI imported in Net/LiveSchool.swift', rules: ['net.import'], files: [[LIVE_SCHOOL, altered(LIVE_SCHOOL_CLEAN, 'import Combine\n', 'import SwiftUI\n')]] },
  { name: 'Network imported in Net/SiteFetcher.swift', rules: ['net.import'], files: [[SITE_FETCHER, altered(SITE_FETCHER_CLEAN, 'import SnowlightCore\n', 'import Network\n')]] },
  { name: 'SnowlightCore imported in Net/PhoneOnline.swift', rules: ['net.import'], files: [[PHONE_ONLINE, altered(PHONE_ONLINE_CLEAN, 'import Foundation\n', 'import Foundation\nimport SnowlightCore\n')]] },
  { name: 'a connection in Net/PhoneOnline.swift', rules: ['net.online', 'view.network'], files: [[PHONE_ONLINE, altered(PHONE_ONLINE_CLEAN, '            let monitor = NWPathMonitor()\n', '            let monitor = NWPathMonitor()\n            let link = NWConnection(host: host, port: 443, using: .tls)\n')]] },
  { name: 'a second monitor in Net/PhoneOnline.swift', rules: ['net.online'], files: [[PHONE_ONLINE, altered(PHONE_ONLINE_CLEAN, '            let monitor = NWPathMonitor()\n', '            let monitor = NWPathMonitor()\n            let other = NWPathMonitor(requiredInterfaceType: .wifi)\n')]] },
  { name: "more asked of the phone's network in Net/PhoneOnline.swift", rules: ['net.online'], files: [[PHONE_ONLINE, altered(PHONE_ONLINE_CLEAN, 'path.status != .unsatisfied', 'path.status != .unsatisfied && !path.isExpensive')]] },
  { name: 'the interface asked in the place of Low Data Mode in Net/PhoneOnline.swift', rules: ['net.online'], files: [[PHONE_ONLINE, altered(PHONE_ONLINE_CLEAN, 'path.isConstrained', 'path.isExpensive')]] },
  { name: 'Low Data Mode not asked in Net/PhoneOnline.swift', rules: ['net.online'], files: [[PHONE_ONLINE, altered(PHONE_ONLINE_CLEAN, 'path.isConstrained', 'false')]] },
  { name: 'the path monitor in another file of Net/', rules: ['view.network'], files: [[NET_OTHER, 'import Foundation\nenum Other {\n    static let monitor = NWPathMonitor()\n}\n']] },
);
// (c) The phone's copies (rule net.kept): each form of Net/KeptFiles.swift broken in its clean sample, each
// name it never holds, the disk in any other file, and a second keeper of them.
for (const entry of KEPT_FORMS) {
  for (const [old, made, said] of entry.breaks) {
    SAMPLES.push({ name: `in Net/KeptFiles.swift, ${said ?? made.trim().split('\n').pop().trim()}`, rules: ['net.kept'], says: entry.what, files: [[KEPT_FILES, altered(KEPT_FILES_CLEAN, old, made)]] });
  }
}
for (const [, what, [old, made]] of KEPT_NEVER) {
  SAMPLES.push({ name: `in Net/KeptFiles.swift, ${made.trim().split('\n')[0].trim()}`, rules: ['net.kept'], says: what, files: [[KEPT_FILES, altered(KEPT_FILES_CLEAN, old, made)]] });
}
SAMPLES.push(
  { name: 'a session in Net/KeptFiles.swift', rules: ['view.network'], files: [[KEPT_FILES, altered(KEPT_FILES_CLEAN, '            try copy.sealed()', '            _ = URLSession.shared\n            try copy.sealed()')]] },
  { name: 'a print in Net/KeptFiles.swift', rules: ['net.log'], files: [[KEPT_FILES, altered(KEPT_FILES_CLEAN, '            try copy.sealed()', '            print(copy.item)\n            try copy.sealed()')]] },
  { name: 'the settings store in Net/KeptFiles.swift', rules: ['view.device'], files: [[KEPT_FILES, altered(KEPT_FILES_CLEAN, '            try copy.sealed()', '            _ = UserDefaults.standard\n            try copy.sealed()')]] },
  { name: 'a file written by another file of Net/', rules: ['view.device'], files: [[NET_OTHER, 'import Foundation\nenum Other {\n    static let files = FileManager.default\n}\n']] },
  { name: "a second keeper of the phone's copies in Net/LiveSchool.swift", rules: ['net.caller'], files: [[LIVE_SCHOOL, altered(LIVE_SCHOOL_CLEAN, '    init(site', '    private let other = KeptFiles()\n    init(site')]] },
  { name: "the keeper of the phone's copies made in a view", rules: ['net.caller'], files: [[VIEW, view('let phone = KeptFiles()')]] },
  { name: "the keeper of the phone's copies named in a debug tour file", rules: ['net.caller'], files: [[`${TOUR_DIR}TourReadProbe.swift`, '#if DEBUG\n@MainActor let phone = KeptFiles()\n#endif\n']] },
);
// (c) Each form of Files/LiveAddress.swift, broken in its clean sample, and what else it may not hold.
SAMPLES.push(
  { name: 'a third live root in Files/LiveAddress.swift', rules: ['core.address'], files: [[LIVE_ADDRESS, altered(LIVE_ADDRESS_CLEAN, 'struct LiveRoot:', 'private let third = "https://live.example.com/v1/"\nstruct LiveRoot:')]] },
  { name: 'another live file in the place of one of the four in Files/LiveAddress.swift', rules: ['core.address'], files: [[LIVE_ADDRESS, altered(LIVE_ADDRESS_CLEAN, '        return "live/season.json"\n', '        return "live/covered.json"\n')]] },
  { name: 'a fifth live file in Files/LiveAddress.swift', rules: ['core.address'], files: [[LIVE_ADDRESS, altered(LIVE_ADDRESS_CLEAN, '    case .day(let day):\n', '    case .covered:\n        return "live/covered.json"\n    case .day(let day):\n')]] },
  { name: 'a fifth live file with a name of its own in Files/LiveAddress.swift', rules: ['core.address'], files: [[LIVE_ADDRESS, altered(LIVE_ADDRESS_CLEAN, '    case .day(let day):\n', '    case .shard(let name):\n        return "schools/" + name.text\n    case .day(let day):\n')]] },
  { name: "another folder in the place of the days' in Files/LiveAddress.swift", rules: ['core.address'], files: [[LIVE_ADDRESS, altered(LIVE_ADDRESS_CLEAN, '"live/days/"', '"live/hours/"')]] },
  { name: 'a session in Files/LiveAddress.swift', rules: ['core.network'], files: [[LIVE_ADDRESS, altered(LIVE_ADDRESS_CLEAN, '        self.address = address\n', '        self.address = address\n        URLSession.shared.dataTask(with: address).resume()\n')]] },
);
for (const entry of LIVE_ADDRESS_FORMS) {
  for (const [old, made, said] of entry.breaks) {
    SAMPLES.push({ name: `in Files/LiveAddress.swift, ${said ?? made.trim().split('\n').pop().trim()}`, rules: ['core.address'], says: entry.what, files: [[LIVE_ADDRESS, altered(LIVE_ADDRESS_CLEAN, old, made)]] });
  }
}
// (c) Each form of Files/SchoolLink.swift, broken in its clean sample, and what else calls or shares.
// (j) The live card in Messages (rules core.card and card.extension).
for (const entry of CARD_LINK_FORMS) {
  for (const [old, made] of entry.breaks) {
    SAMPLES.push({ name: `in Files/CardLink.swift, ${made === '' ? `no ${old.trim()}` : made.trim()}`, rules: ['core.card'], says: entry.what, files: [[CARD_LINK, altered(CARD_LINK_CLEAN, old, made)]] });
  }
}
for (const [path, , what, [old, made]] of WIDGET_FORMS) {
  SAMPLES.push({ name: `in ${path}, ${made === '' ? `no ${old.trim()}` : made}`, rules: ['widget.lock'], says: what, files: [[path, altered(WIDGET_CLEAN.get(path) ?? SHOWN_CLEAN, old, made)]] });
}
for (const [path, , what, [old, made]] of CARD_FORMS) {
  SAMPLES.push({ name: `in ${path}, ${made === '' ? `no ${old.trim()}` : made}`, rules: ['card.extension'], says: what, files: [[path, altered(CARD_CLEAN.get(path), old, made)]] });
}
for (const [path, , what, breaks] of SENT_TEXTS) {
  for (const [old, made] of breaks) {
    SAMPLES.push({ name: `in ${path}, ${made.trim() === '' ? `no ${old.trim()}` : made.trim()}`, rules: [SENT_RULES.get(path)], says: what, files: [[path, altered(SENT_CLEAN.get(path), old, made)]] });
  }
}
for (const [path, , what, [old, made]] of OFF_TEXTS) {
  SAMPLES.push({ name: `in ${path}, ${made.trim() === '' ? `no ${old.trim()}` : made.trim()}`, rules: ['alerts.part'], says: what, files: [[path, altered(CLEAN.get(path), old, made)]] });
}
SAMPLES.push({ name: 'the place of an invitation in no file', rules: ['alerts.part'], says: '0 times', files: [[JOIN_PLACE, null]] });
for (const [path, , , sample] of SENT_NAMES) {
  if (sample === null) continue;
  SAMPLES.push(
    { name: `${sample}, in a view`, rules: [SENT_RULES.get(path)], files: [[VIEW, view(sample)]] },
    { name: `${sample}, once more in ${path}`, rules: [SENT_RULES.get(path)], files: [[path, `${SENT_CLEAN.get(path)}${sample}\n`]] },
  );
}
SAMPLES.push(
  { name: 'a second session in Net/ServerFetcher.swift', rules: ['view.network'], files: [[SERVER_FETCHER, `${SENT_CLEAN.get(SERVER_FETCHER)}let other = URLSession.shared\n`]] },
  { name: 'an address in Net/ServerFetcher.swift', rules: ['net.server'], files: [[SERVER_FETCHER, `${SENT_CLEAN.get(SERVER_FETCHER)}let other = "https://example.com/"\n`]] },
  { name: 'a print in Net/ServerFetcher.swift', rules: ['net.log'], files: [[SERVER_FETCHER, `${SENT_CLEAN.get(SERVER_FETCHER)}func say() {\n    print(1)\n}\n`]] },
  { name: 'a call sent by a view of another part', rules: ['net.caller'], files: [[VIEW, view('let sent = ServerFetcher.shared')]] },
  { name: 'a call sent by the debug tour', rules: ['net.caller'], files: [[TOUR, '#if DEBUG\nlet sent = ServerFetcher.shared\n#endif\n']] },
  { name: 'a call sent by the live card', rules: ['net.caller'], files: [[CARD_STORE, `${CARD_CLEAN.get(CARD_STORE)}let sent = ServerFetcher.shared\n`]] },
  { name: 'a key read by a view of another part', rules: ['phone.keys'], files: [[VIEW, view('let key = PhoneKey.friends.read()')]] },
  { name: "a notice of the kit's own in Alerts/PhoneNotices.swift", rules: ['phone.install'], files: [[PHONE_NOTICES, `${SENT_CLEAN.get(PHONE_NOTICES)}let other = UNMutableNotificationContent()\n`]] },
  { name: 'iOS asked for leave once more in Alerts/PhoneNotices.swift', rules: ['alerts.notices'], files: [[PHONE_NOTICES, `${SENT_CLEAN.get(PHONE_NOTICES)}func again(_ center: Center) async {\n    _ = try? await center.requestAuthorization(options: [])\n}\n`]] },
  { name: "a notice in another file of the kit's Alerts/", rules: ['phone.install'], files: [[`${ALERTS_KIT}Other.swift`, 'import SnowlightCore\nlet other = UNMutableNotificationContent()\n']] },
  { name: 'words written in Alerts/NoticeSchool.swift', rules: ['alerts.notices', 'words.literal'], files: [[ALERT_SCHOOL, `${SENT_CLEAN.get(ALERT_SCHOOL)}let line = "Closed"\n`]] },
  { name: "a notice from a server asked for in the debug tour", rules: ['phone.install'], files: [[TOUR_ALERTS, '#if DEBUG\nlet asked = app.registerForRemoteNotifications()\n#endif\n']] },
  { name: "the app's own object read once more in Age/AgeWait.swift", rules: ['view.device'], files: [[AGE_WAIT, `${SENT_CLEAN.get(AGE_WAIT)}let icon = UIApplication.shared.alternateIconName\n`]] },
  { name: 'a storm card started by the kit', rules: ['alerts.storm'], files: [[STORM_CARDS, `${SENT_CLEAN.get(STORM_CARDS)}let made = try? Activity.request(attributes: card, content: content)\n`]] },
  { name: 'the settings store once more in Alerts/AlertsDesk.swift', rules: ['view.device'], files: [[ALERTS_DESK, `${SENT_CLEAN.get(ALERTS_DESK)}let other = UserDefaults.standard\n`]] },
  { name: 'a second address in Files/ServerAddress.swift', rules: ['core.server'], files: [[SERVER_ADDRESS, `${SENT_CLEAN.get(SERVER_ADDRESS)}private let other = "https://example.com/v1/"\n`]] },
  { name: 'a URL made once more in Files/ServerAddress.swift', rules: ['core.server', 'core.network'], files: [[SERVER_ADDRESS, `${SENT_CLEAN.get(SERVER_ADDRESS)}let other = URL(string: name)\n`]] },
  { name: "the server's address in another file of SnowlightCore", rules: ['core.network'], files: [[CORE_FILE, core('let root = "https://snowlight-api.claudette-speaking.workers.dev/v1/"')]] },
  { name: "another address in Files/JoinLink.swift", rules: ['core.card'], files: [[JOIN_LINK, `${SENT_CLEAN.get(JOIN_LINK)}private let other = "https://example.com/"\n`]] },
  { name: "another address in Files/InviteLink.swift", rules: ['core.card'], files: [[INVITE_LINK, `${SENT_CLEAN.get(INVITE_LINK)}private let other = "https://example.com/"\n`]] },
  { name: "another person's mail in Files/InviteLink.swift", rules: ['signing.email'], files: [[INVITE_LINK, `${SENT_CLEAN.get(INVITE_LINK)}// ${EMAIL_LIKE}\n`]] },
  { name: 'a second mail in Files/InviteLink.swift', rules: ['core.link'], files: [[INVITE_LINK, `${SENT_CLEAN.get(INVITE_LINK)}private let other = "mailto:"\n`]] },
  { name: 'our mail in another file', rules: ['signing.email'], files: [[CORE_FILE, `// ${OUR_MAIL}\n`]] },
  { name: 'one more right for the app', rules: ['alerts.part'], says: 'what the app asks Apple for', files: [[PUSH_RIGHTS, plistOf(`${PUSH_RIGHTS_HOLDS} com.apple.developer.healthkit`)]] },
  { name: "the alerts' project without the storm card", rules: ['alerts.part'], files: [[ALERTS_PROJECT, altered(ALERTS_CLEAN.get(ALERTS_PROJECT), '        INFOPLIST_KEY_NSSupportsLiveActivities: "YES"\n', '')]] },
  { name: "another target in the alerts' project", rules: ['alerts.part'], says: 'the storm card alone', files: [[ALERTS_PROJECT, `${ALERTS_CLEAN.get(ALERTS_PROJECT)}  Other:\n    platform: iOS\n`]] },
  { name: 'the alerts in the plain project', rules: ['widget.lock'], files: [['ios/project.yml', 'targets:\n  Snowlight:\n    settings:\n      base:\n        SNOWLIGHT_PUSH: production\n']] },
  { name: 'the form with alerts known by another setting', rules: ['alerts.part', 'words.literal'], files: [[THIS_APP, altered(THIS_APP_CLEAN, STORM_SETTING, 'OtherSetting')]] },
  { name: 'the shared folder asked for by the pictures in another way', rules: ['widget.lock'], files: [[SCHOOL_PICTURES, view('let folder = SharedPlace.folder() != nil ? more : none')]] },
  { name: 'whether the shared folder is there, asked by another file of the pictures', rules: ['widget.lock'], files: [[`${PICTURE_DIR}PicturePicker.swift`, view('let canKeep = SharedPlace.folder() != nil')]] },
  { name: "a school's picture put there by another view", rules: ['widget.lock'], files: [[VIEW, view('let kept = SharedPlace.put(picture: nil, of: school)')]] },
  { name: 'a second root that does not serve the openings', rules: ['net.site'], says: 'live/opens.json', files: [[SITE_LIVE.proxy, altered(PROXY_CLEAN, 'live\\/opens\\.json|', '')]] },
);
for (const [, what, example] of CARD_NEVER) {
  SAMPLES.push({ name: `in the live card: ${what}`, rules: ['card.extension'], says: what, files: [[CARD_CONTROLLER, altered(CARD_CLEAN.get(CARD_CONTROLLER), '        address = message\n', `        address = message\n        ${example}\n`)]] });
}
SAMPLES.push(
  { name: 'another site in Files/CardLink.swift', rules: ['core.card'], files: [[CARD_LINK, `${CARD_LINK_CLEAN}private let other = "https://example.com/?school="\n`]] },
  { name: 'a session in Files/CardLink.swift', rules: ['core.network'], files: [[CARD_LINK, `${CARD_LINK_CLEAN}let session = URLSession.shared\n`]] },
  { name: 'who a text goes to, named by the button that starts it', rules: ['card.extension'], files: [[`${TEXT_DIR}TextUpdate.swift`, view('sheet.recipients = names')]] },
  { name: "another file in the live card's folder", rules: ['card.extension'], files: [[`${CARD}Other.swift`, 'import SwiftUI\n']] },
  { name: 'a permission asked for by the live card', rules: ['card.extension'], files: [[CARD_PLIST, altered(CARD_PLIST_CLEAN, '<key>NSExtension</key>', '<key>NSContactsUsageDescription</key>\n\t<string>To pick a friend</string>\n\t<key>NSExtension</key>')]] },
  { name: 'an entitlement of the live card', rules: ['card.extension'], files: [[CARD_PROJECT, altered(CARD_PROJECT_CLEAN, '        PRODUCT_NAME: SnowlightCard\n', '        PRODUCT_NAME: SnowlightCard\n        CODE_SIGN_ENTITLEMENTS: Widget/AppGroup.entitlements\n')]] },
  { name: "the live card's file without its target", rules: ['card.extension'], files: [[CARD_PROJECT, altered(CARD_PROJECT_CLEAN, '  SnowlightCard:\n', '')]] },
  { name: 'another address brought to the app', rules: ['card.extension'], files: [[CARD_OPENS, altered(CARD_OPENS_CLEAN, '<string>snowlight</string>', '<string>snowlight</string>\n\t\t\t\t<string>https</string>')]], says: 'one address of its own' },
  { name: "the app's own address in the plain project", rules: ['widget.lock'], files: [['ios/project.yml', 'targets:\n  Snowlight:\n    info:\n      properties:\n        CFBundleURLTypes: []\n']] },
  { name: 'the live card in the plain project', rules: ['widget.lock'], files: [['ios/project.yml', 'targets:\n  SnowlightCard:\n    type: app-extension.messages\n']] },
  { name: 'another part of the app looked for', rules: ['card.extension', 'words.literal'], files: [[THIS_APP, altered(THIS_APP_CLEAN, CARD_BUNDLE, 'Other.appex')]] },
  { name: "the app's bundle read once more in Text/ThisApp.swift", rules: ['view.device'], files: [[THIS_APP, `${THIS_APP_CLEAN}let name = Bundle.main.bundleIdentifier\n`]] },
  { name: 'words written in the live card', rules: ['words.text', 'words.literal'], files: [[CARD_CONTROLLER, `${CARD_CLEAN.get(CARD_CONTROLLER)}let line = Text("Closed")\n`]] },
  { name: 'the store read once more in the live card', rules: ['view.device'], files: [[CARD_STORE, `${CARD_CLEAN.get(CARD_STORE)}let all = UserDefaults.standard\n`]] },
  { name: 'a second reader in the live card', rules: ['net.caller'], files: [[CARD_READS, `${CARD_CLEAN.get(CARD_READS)}let other = LiveSchool(site: site)\n`]] },
  { name: 'the live card reading through another file', rules: ['net.caller'], files: [[CARD_STORE, `${CARD_CLEAN.get(CARD_STORE)}let other = SiteFetcher()\n`]] },
);
for (const entry of SCHOOL_LINK_FORMS) {
  for (const [old, made, said] of entry.breaks) {
    SAMPLES.push({ name: `in Files/SchoolLink.swift, ${said ?? (made === '' ? `no ${old.trim()}` : made.trim())}`, rules: ['core.link'], says: entry.what, files: [[SCHOOL_LINK, altered(SCHOOL_LINK_CLEAN, old, made)]] });
  }
}
SAMPLES.push(
  { name: 'a third address in Files/SchoolLink.swift', rules: ['core.link'], files: [[SCHOOL_LINK, altered(SCHOOL_LINK_CLEAN, 'struct SchoolLink:', 'private let other = "https://snowlightmap.com/?zip="\nstruct SchoolLink:')]] },
  { name: 'a session in Files/SchoolLink.swift', rules: ['core.network'], files: [[SCHOOL_LINK, altered(SCHOOL_LINK_CLEAN, '        self.address = address\n', '        self.address = address\n        URLSession.shared.dataTask(with: address).resume()\n')]] },
  { name: "the site's page for a school in another file of SnowlightCore", rules: ['core.network'], files: [[CORE_FILE, core(`let page = "${SCHOOL_PAGE}"`)]] },
  { name: 'a call in another file of SnowlightCore', rules: ['core.link'], files: [[CORE_FILE, core('let call = "tel:+1" + digits')]] },
  { name: 'a mail in the names file', rules: ['core.link', 'words.names'], files: [[NAMES, 'enum MailName {\n    static let ours = "mailto:someone"\n}\n']] },
  { name: 'the share sheet opened by another view', rules: ['view.share'], files: [[VIEW, view('ShareLink(item: image, preview: preview)')]] },
  { name: 'all the photos asked for', rules: ['view.share'], files: [[PROJECT, `${PROJECT_CLEAN}  INFOPLIST_KEY_NSPhotoLibraryUsageDescription: "To look"\n`]] },
  { name: 'no sentence for saving a shared card', rules: ['view.share'], files: [[PROJECT, PROJECT_CLEAN.replace(`  ${PHOTO_SENTENCE}\n`, '')]] },
  { name: 'the older share sheet', rules: ['view.share'], files: [[VIEW, view('let sheet = UIActivityViewController(activityItems: [image], applicationActivities: nil)')]] },
  { name: 'another text shared from Shell/Shown.swift', rules: ['view.share'], files: [[SHOWN, altered(SHOWN_CLEAN, 'share.text.drawnString', 'share.text.drawnString + more')]] },
  { name: "another thing beside the school's card in the share sheet", rules: ['view.share'], files: [[SHOWN, altered(SHOWN_CLEAN, 'story: story), share', 'story: story), more, share')]] },
  { name: "a second sheet for the school's card", rules: ['view.share'], files: [[SHOWN, `${SHOWN_CLEAN}let more = ${SHARE_CARD_SHEET}\n`]] },
  { name: 'an activity of the app\'s own in the share sheet', rules: ['view.share'], files: [[SHOWN, altered(SHOWN_CLEAN, 'applicationActivities: nil', 'applicationActivities: [UIActivity()]')]] },
  { name: "the school's card's sheet in another view", rules: ['view.share'], files: [[VIEW, view(`let sheet = ${SHARE_CARD_SHEET}`)]] },
  { name: 'a second share sheet in Shell/Shown.swift', rules: ['view.share'], files: [[SHOWN, SHOWN_CLEAN + 'struct More: View {\n    var body: some View { ShareLink(item: share.text.drawnString, subject: share.title?.text) { label } }\n}\n']] },
);
// (c) Each form of the site's fetcher, those it shares with the live one among them, broken in its clean sample too.
for (const entry of SITE_FETCHER_FORMS) {
  for (const [old, made, said] of entry.breaks) {
    const change = said ?? (made.trim() === '' ? `no ${old.trim()}` : made.trim().split('\n').pop().trim());
    SAMPLES.push({ name: `in Net/SiteFetcher.swift, ${change}`, rules: ['net.fetch'], says: entry.what, files: [[SITE_FETCHER, altered(SITE_FETCHER_CLEAN, old.replace('LiveFetcher', 'SiteFetcher'), made.replace('LiveFetcher', 'SiteFetcher'))]] });
  }
}
for (const [, what, [old, made, said]] of SITE_FETCHER_NEVER) {
  SAMPLES.push({ name: `in Net/SiteFetcher.swift, ${said ?? made.trim().split('\n').pop().trim()}`, rules: ['net.fetch'], says: what, files: [[SITE_FETCHER, altered(SITE_FETCHER_CLEAN, old, made)]] });
}
// (c) The tag sent as If-None-Match is the caller's own (rule net.fetch, the entry for `held`):
// each of these sends something else through the same setValue, and each is refused for the
// binding's own reason.
const PROBE_STRUCT = ['actor LiveFetcher {\n', 'struct Probe {\n    let value: String\n}\nactor LiveFetcher {\n'];
const CALLER_DATA = ['tag held: Tag?) -> AsyncStream<Part> {', 'tag held: Tag?, school: Data) -> AsyncStream<Part> {'];
SAMPLES.push(
  { name: "a tuple's value sent as If-None-Match", rules: ['net.fetch'], says: HELD_WHAT, files: [[LIVE_FETCHER, fetcherWith(['        if let tag = held {\n', '        if let tag = Optional((value: DeviceClock.zone().base64EncodedString(), at: 0)) {\n'])]] },
  { name: "a local struct's value field sent as If-None-Match", rules: ['net.fetch'], says: HELD_WHAT, files: [[LIVE_FETCHER, fetcherWith(PROBE_STRUCT, ['        if let tag = held {\n', '        if let tag = Optional(Probe(value: "en")) {\n'])]] },
  { name: "a caller's Data sent as base64 as If-None-Match", rules: ['net.fetch'], says: HELD_WHAT, files: [[LIVE_FETCHER, fetcherWith(PROBE_STRUCT, CALLER_DATA, ['        if let tag = held {\n', '        if let tag = Optional(Probe(value: school.base64EncodedString())) {\n'])]] },
  { name: 'held declared again before it is sent', rules: ['net.fetch'], says: HELD_WHAT, files: [[LIVE_FETCHER, fetcherWith(PROBE_STRUCT, CALLER_DATA, ['        if let tag = held {\n', '        let held = Optional(Probe(value: school.base64EncodedString()))\n        if let tag = held {\n'])]] },
  { name: "a caller's Data sent in place of a missing tag", rules: ['net.fetch'], says: HELD_WHAT, files: [[LIVE_FETCHER, fetcherWith(PROBE_STRUCT, CALLER_DATA, ['        if let tag = held {\n', '        if let tag = held ?? Optional(Probe(value: school.base64EncodedString())) {\n'])]] },
);
// (c) Each of net.fetch's names and forms, and each name it refuses, planted by itself in the
// clean live fetcher: each change must be refused by net.fetch for that entry's own reason.
for (const entry of LIVE_FETCHER_FORMS) {
  for (const [old, made, said] of entry.breaks) {
    const change = said ?? (made.trim() === '' ? `no ${old.trim()}` : made.trim().split('\n').pop().trim());
    SAMPLES.push({ name: `in Net/LiveFetcher.swift, ${change}`, rules: ['net.fetch'], says: entry.what, files: [[LIVE_FETCHER, fetcher(old, made)]] });
  }
}
for (const [, what, [old, made, said]] of LIVE_FETCHER_NEVER) {
  SAMPLES.push({ name: `in Net/LiveFetcher.swift, ${said ?? made.trim().split('\n').pop().trim()}`, rules: ['net.fetch'], says: what, files: [[LIVE_FETCHER, fetcher(old, made)]] });
}

/** The rules, each of which at least one sample must hold. */
const RULES = [
  'signing.file', 'signing.profile', 'signing.identity', 'signing.team', 'signing.device', 'signing.email', 'signing.ignore',
  'signing.build', 'workflow.signing', 'workflow.store',
  'workflow.secrets', 'runner.label', 'workflow.uses', 'workflow.permissions', 'workflow.syntax', 'workflow.zone',
  'words.literal', 'words.names', 'words.text', 'words.table', 'words.drawn', 'words.system', 'words.value',
  'view.device', 'view.layout', 'view.network', 'view.import', 'code.unsafe',
  'core.showntext', 'core.screenliteral', 'core.publicstring', 'language.file',
  'appwords.list', 'appwords.format', 'appwords.banned', 'appwords.style', 'appformat.literal',
  'core.import', 'core.device', 'core.network', 'core.address', 'core.server', 'core.link', 'core.card', 'core.formatter', 'core.pattern', 'core.crash',
  'tests.device', 'tests.network', 'tests.import', 'tests.skip', 'tests.count',
  'families.unnamed', 'families.missing',
  'tour.debug',
  'glyph.flat',
  'map.import', 'map.mln', 'map.package', 'map.view', 'tour.network',
  'map.names', 'map.address', 'map.resources', 'map.engine', 'map.host', 'map.location', 'view.settings', 'view.share', 'phone.install', 'map.rate', 'duo.window', 'widget.lock', 'card.extension', 'alerts.part', 'alerts.notices', 'alerts.desk', 'alerts.storm', 'phone.keys', 'phone.age',
  'device.clock', 'net.fetch', 'net.address', 'net.literal', 'net.log', 'net.import', 'net.site', 'net.caller', 'net.online', 'net.kept', 'net.server',
];

/**
 * Runs the samples. Returns what is wrong with the guards themselves; empty when every
 * sample is refused by its rules and the clean tree passes.
 */
function selfTest(banned) {
  const wrong = [];
  for (const cleanHit of checkTree(CLEAN, banned)) {
    wrong.push(`the clean sample was refused: [${cleanHit.rule}] ${cleanHit.path}:${cleanHit.line} ${cleanHit.what}`);
  }
  const held = new Set();
  for (const sample of SAMPLES) {
    const tree = new Map(CLEAN);
    for (const [path, text] of sample.files) {
      if (text === null && CLEAN.has(path)) tree.delete(path);
      else tree.set(path, text);
    }
    const hits = checkTree(tree, banned);
    const fired = new Set(hits.map((one) => one.rule));
    for (const rule of sample.rules) {
      if (!fired.has(rule)) {
        wrong.push(`the sample '${sample.name}' was not refused by the rule ${rule} (it fired: ${[...fired].join(', ') || 'nothing'})`);
      } else if (sample.says !== undefined && !hits.some((one) => one.rule === rule && one.what.includes(sample.says))) {
        // A sample that names its reason is refused for that reason, not by another entry by chance.
        wrong.push(`the sample '${sample.name}' was refused by the rule ${rule}, but not for its own reason (${sample.says})`);
      } else {
        held.add(rule);
      }
    }
  }
  for (const rule of RULES) {
    if (!held.has(rule)) wrong.push(`no sample holds the rule ${rule}`);
  }
  for (const rule of held) {
    if (!RULES.includes(rule)) wrong.push(`the rule ${rule} is not in the list of rules`);
  }
  return wrong;
}

// The real tree ----------------------------------------------------------------------------

/** Every file under a folder, as repository paths, leaving out what a build leaves behind. */
function walk(folder, into) {
  const absolute = join(REPO, ...folder.split('/'));
  if (!existsSync(absolute)) return;
  for (const name of readdirSync(absolute).sort()) {
    const path = `${folder}/${name}`;
    const stat = statSync(join(absolute, name));
    if (stat.isDirectory()) {
      if (!BUILD_FOLDERS.has(name)) walk(path, into);
    } else if (stat.isFile()) {
      into.push(path);
    }
  }
}

/**
 * The files to check. In a git checkout: what is committed or would be (tracked, or new
 * and not ignored), so a Local.xcconfig that git ignores on the borrowed Mac is not taken
 * for a committed one. Anywhere else (an export of a commit): every file there is.
 */
function listFiles() {
  const asked = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: REPO, encoding: 'utf8' });
  if (asked.status === 0 && asked.stdout.trim() !== '' && sameFolder(asked.stdout.trim(), REPO)) {
    const listed = spawnSync(
      'git',
      ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'ios', '.github/workflows'],
      { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    );
    if (listed.status === 0) {
      const paths = listed.stdout
        .split('\0')
        .filter((path) => path !== '' && existsSync(join(REPO, ...path.split('/'))));
      return { paths: paths.sort(), how: 'the files git tracks or would add' };
    }
  }
  const paths = [];
  walk('ios', paths);
  walk('.github/workflows', paths);
  return { paths: paths.sort(), how: 'every file in the folder (not a git checkout)' };
}

function sameFolder(one, other) {
  const tidy = (path) => {
    const resolved = join(path);
    return resolved.endsWith(sep) ? resolved.slice(0, -1) : resolved;
  };
  return tidy(one) === tidy(other);
}

/**
 * A file is text when its ending says so, or when its bytes are UTF-8 with no zero byte (an
 * entitlements file, a scheme, an export's options): so the values of (a) are looked for in
 * every file that could hold them, whatever it is called.
 */
function readTree() {
  const { paths, how } = listFiles();
  /** @type {Map<string, string | null>} */
  const files = new Map();
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  for (const path of paths) {
    if (!path.startsWith('ios/') && !isIosWorkflow(path) && !isOtherWorkflow(path)) continue;
    const name = path.split('/').pop() ?? '';
    const bytes = readFileSync(join(REPO, ...path.split('/')));
    let text = null;
    if (TEXT_ENDINGS.some((ending) => name.endsWith(ending))) {
      text = bytes.toString('utf8');
    } else if (!bytes.includes(0)) {
      try {
        text = utf8.decode(bytes);
      } catch {
        text = null;
      }
    }
    files.set(path, text);
  }
  // The site's files rules net.site, map.address and core.address read, beside the tree: never checked as the tree's own.
  for (const path of new Set([...Object.values(SITE_LIVE), ...MAP_ADDRESSES.filter((one) => one.site !== null).map((one) => one.site[0]), SITE_PAGES_SITE])) {
    const absolute = join(REPO, ...path.split('/'));
    if (existsSync(absolute)) files.set(path, readFileSync(absolute, 'utf8'));
  }
  return { files, how };
}

function nodeIsNewEnough() {
  const [major, minor] = process.versions.node.split('.').map((part) => Number(part));
  return major > 22 || (major === 22 && minor >= 18);
}

async function main() {
  const say = (line) => process.stdout.write(`${line}\n`);
  if (!nodeIsNewEnough()) {
    say(`check-ios: this needs Node 22.18 or newer; this is ${process.versions.node}`);
    return 3;
  }

  let banned;
  try {
    const site = await import(pathToFileURL(join(REPO, 'web', 'scripts', 'check-copy.mjs')).href);
    banned = site.BANNED;
  } catch (error) {
    say(`check-ios: the site's list of banned words could not be loaded: ${error instanceof Error ? error.message : error}`);
    return 1;
  }
  if (!Array.isArray(banned) || banned.length < 10 || !banned.every((entry) => Array.isArray(entry) && entry.length === 2)) {
    say("check-ios: web/scripts/check-copy.mjs no longer exports BANNED as a list of [label, pattern] pairs");
    return 1;
  }

  const wrong = selfTest(banned);
  if (wrong.length > 0) {
    say('check-ios: the guards failed their own test, so nothing they say can be trusted:');
    for (const line of wrong) say(`  ${line}`);
    return 1;
  }
  say(`self-test: ${SAMPLES.length} samples refused, each by its rule; ${RULES.length} rules held; the clean sample passed`);

  const { files, how } = readTree();
  // The checks mean nothing if they looked in the wrong place.
  const needed = [SHOWN, NAMES, WINDOW_STYLE, APP_WORDS_SWIFT, APP_WORDS_LIST, TEST_COUNT, KIT_PACKAGE, 'ios/project.yml', `${WORKFLOWS}ios-core.yml`, `${WORKFLOWS}ios-app.yml`];
  const absent = needed.filter((path) => !files.has(path));
  if (absent.length > 0) {
    say(`check-ios: these files were not found, so the tree is not what the guards expect: ${absent.join(', ')}`);
    return 1;
  }

  const hits = checkTree(files, banned);
  const paths = [...files.keys()];
  const counts = [
    `${paths.length} files (${how})`,
    `${paths.filter(isViewCode).length} view files`,
    `${paths.filter((path) => path.startsWith(CORE) && path.endsWith('.swift')).length} core source files`,
    `${paths.filter((path) => path.startsWith(CORE_TESTS) && path.endsWith('.swift')).length} test files`,
    `${paths.filter((path) => path.startsWith(UI_TESTS) && path.endsWith('.swift')).length} UI test files`,
    `${paths.filter(isIosWorkflow).length} workflows`,
    `${paths.filter((path) => path.startsWith(GOLDEN) && path.endsWith('.json')).length} golden families`,
    `${banned.length} banned words from the site`,
  ];
  say(`checked: ${counts.join(', ')}`);
  if (hits.length > 0) {
    for (const one of hits) say(`${one.path}${one.line > 0 ? `:${one.line}` : ''}: [${one.rule}] ${one.what}`);
    say(`check-ios: ${hits.length} ${hits.length === 1 ? 'problem' : 'problems'}`);
    return 1;
  }
  say('check-ios: clean');
  return 0;
}

process.exitCode = await main();

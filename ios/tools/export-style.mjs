// export-style.mjs: the site's map style, exported for the iPhone app's map engine (M3 part 1,
// SPEC r6 2.2), and checked against what that engine can draw.
//
//   node ios/tools/export-style.mjs [--spec <tgz>]           write the map's style files
//   node ios/tools/export-style.mjs --check [--spec <tgz>]   write nothing; compare
//
// It builds the site's own style (web/src/map/basemap/style.ts) in plain Node, through the
// app's hooks (node-register.mjs) and style-hooks.mjs, for each appearance with the site's own
// theme: Midnight for dark, Daylight for light, with the phone rules and the page's own
// --hairline at a 3x screen (web/index.html's min-resolution rules: 0.6 px, the width of the
// coasts, borders, state lines and ink edges of both themes). It applies the
// replacements of ios/tools/style-native.json (the rows of SPEC r6 2.2's table), each by its
// own function below, and writes, under ios/SnowlightKit/Sources/SnowlightKit/Map/Styles/:
//
//   dark.json, light.json      the two styles; from step 3b2 each names the two bundled fonts
//                              (Map/Fonts/, make-map-fonts.sh) in its font-faces, for the
//                              site's two families, with map-font-advances.json's ranges
//   us-lines.json              the site's bundled land and lines (splitUsLines' first half)
//   us-names.json              its city names, each with a numeric id (its place in the file)
//   us-state-names.json        its state names, each with a numeric id (its place in the site's
//                              namedStates order) and the zooms it is named from, fromSmall
//                              and from
//   home-cut.json              for each window of ios/tools/map-windows.json, in its order, the
//                              ids of the city and state names the site's own namesCutByEdges
//                              and stateNamesCutByEdges leave out at that window's home view
//                              (from step 3b1), measured with Geist Map Medium's advances from
//                              ios/tools/map-font-advances.json (make-map-fonts.sh); each
//                              window's home zoom is printed beside its table
//
// Every file is written compact, with no time stamp, so two runs give the same bytes on any
// machine and in any zone. --check makes them again and compares bytes, so a change to the
// site's style or its bundled geography with no new export fails. It also checks that
// us-names.json and us-state-names.json together are the site's own us-names file, feature
// for feature, less the fields the export adds, and that the state table is the site's
// namedStates. From step 2b it also checks that every snowlight-resource:/ URL in either style
// names a committed file under Map/ (the mask archive, us-mask-native.pmtiles, is made by
// export-mask.mjs and checked there; this byte check covers only the six files above), and
// from step 3b2 that every snowlight-resource:/Fonts/ URL names a committed font there.
//
// The check against the engine: every layer type, layout and paint property (and its
// data-driven use), root key, source key, layer filter and expression operator in both
// exported styles is looked up in the style spec's own support table (sdk-support, "ios"),
// from @maplibre/maplibre-gl-style-spec at the version web/package-lock.json names, fetched
// from the npm registry and checked against the lock's integrity (never from node_modules).
// A piece is "read" when its iOS entry is a version at or below the engine pinned in
// ios/SnowlightKit/Package.swift; "marked otherwise" (a failure) when its entry is anything
// else; "unlisted" (a failure unless style-native.json names it, with its proof) when the
// table has no iOS entry for it. The report is printed on every run, and the check's
// self-test refuses its samples on every run.
//
// The site's look() (web/src/map/basemap/index.ts) imports maplibre-gl and cannot load in
// plain Node, so its lines are restated below; their sha256 is printed and compared with the
// one style-native.json holds, so a change to them fails here (a warning on the words watch).
//
// Exit codes:
//   0  everything matches (or, when writing, everything was written)
//   1  a file differs from what the site makes now, the support check failed, or its
//      self-test passed a sample it must refuse
//   2  the site's code could not be loaded or run, or the style spec could not be fetched
//   3  Node is older than 22.18, or the arguments are wrong
//   4  a site file that was loaded lies outside web/src, which the words watch covers
//
// Node's built-in modules only, and curl to fetch the style spec: it needs no `npm ci`.

// The export reads no clock; CI runs it under two odd zones to prove it.
if (process.env.TZ === undefined || process.env.TZ === '' || process.env.TZ === 'UTC') {
  process.env.TZ = 'America/St_Johns';
}

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { register } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

const EXIT_DIFFERS = 1;
const EXIT_CANNOT_LOAD = 2;
const EXIT_USAGE = 3;
const EXIT_OUTSIDE_WATCH = 4;

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = realpathSync(join(HERE, '..', '..'));
const WEB = join(REPO, 'web');
const SITE = join(WEB, 'src');
const MAP = join(REPO, 'ios', 'SnowlightKit', 'Sources', 'SnowlightKit', 'Map');
const STYLES = join(MAP, 'Styles');
const CORRECTIONS = join(HERE, 'style-native.json');
const WINDOWS = join(HERE, 'map-windows.json');
/** Geist Map Medium's advances, made by make-map-fonts.sh (SPEC r6 2.3), for the home cut. */
const FONT_ADVANCES = join(HERE, 'map-font-advances.json');
const KIT_MANIFEST = join(REPO, 'ios', 'SnowlightKit', 'Package.swift');
const LOCK = join(WEB, 'package-lock.json');
const STYLE_SPEC_PACKAGE = '@maplibre/maplibre-gl-style-spec';
/** The support table inside the style spec's package tarball. */
const STYLE_SPEC_TABLE = 'package/src/reference/v8.json';
/** The site file whose look() is restated here, and the function's first line there. */
const LOOK_FILE = 'web/src/map/basemap/index.ts';
const LOOK_START = 'function look(): BasemapLook {';

/** The one placeholder for the kit's own resource folder (MapResources.swift replaces it). */
const RESOURCE = 'snowlight-resource:/';
/** The placeholder for the street tiles' address (MapStyles.swift replaces it). */
const TILES = 'snowlight-tiles:/';
/** The placeholder for the school archive's address (MapStyles.swift replaces it). */
const SCHOOLS = 'snowlight-schools:/';
/** The street tiles' source as the style holds it, which a release build replaces with the site's address (Map/MapStyles.swift). */
const STREET_TILES = `"tiles":["${TILES}{z}/{x}/{y}"]`;
/** The app's color tokens: the lights take the drawing's status colors from there, so the map and the panel agree. */
const TOKENS_SWIFT = join(REPO, 'ios', 'SnowlightCore', 'Sources', 'SnowlightCore', 'State', 'Tokens.swift');
/** What a tap on the map is judged by: the sizes of the marks as they are drawn (Screens/MapTap.swift). */
const MAP_MARKS_SWIFT = join(REPO, 'ios', 'SnowlightCore', 'Sources', 'SnowlightCore', 'State', 'MapMarks.swift');
const LIGHT_CROWD_SWIFT = join(REPO, 'ios', 'SnowlightCore', 'Sources', 'SnowlightCore', 'State', 'LightCrowd.swift');
/** The archive of no school the style names until the site's list of files gives the real one: the tour's own. */
const NO_SCHOOLS = 'no-schools.pmtiles';
const TOUR_NO_SCHOOLS = join(REPO, 'ios', 'SnowlightCore', 'Tests', 'SnowlightCoreTests', 'Fixtures', 'tour', 'tiles', 'tour-map-schools.pmtiles');
/** The style files' URLs, below the kit's resource folder (.copy("Map/Styles") keeps the name). */
const STYLE_URL = (file) => `${RESOURCE}Styles/${file}`;
/** The fonts' URLs, below the kit's resource folder (.copy("Map/Fonts") keeps the name). */
const FONT_URL = (file) => `${RESOURCE}Fonts/${file}`;
/**
 * The bundled font of each of the site's map families (MAP_FONTS, fonts.ts), by MAP_FONTS' key:
 * the files make-map-fonts.sh writes under Map/Fonts/ (SPEC r6 2.3), weight 400 and 500.
 */
const FONT_FILES = { regular: 'GeistMap-Regular.ttf', medium: 'GeistMap-Medium.ttf' };

/** Each appearance and the site's theme it is drawn with (THEMES; O1, R8). */
const APPEARANCES = [
  { file: 'dark.json', theme: 'midnight' },
  { file: 'light.json', theme: 'daylight' },
];

class Stop extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function say(line) {
  process.stdout.write(`${line}\n`);
}

function repoPath(absolute) {
  return relative(REPO, absolute).split(sep).join('/');
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function copyOf(value) {
  return JSON.parse(JSON.stringify(value));
}

function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function nodeIsNewEnough() {
  const [major, minor] = process.versions.node.split('.').map((part) => Number(part));
  return major > 22 || (major === 22 && minor >= 18);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

// The site's code ------------------------------------------------------------------------

/**
 * Loads the site's modules the export calls. Nothing may be loaded from outside web/src,
 * which the words watch covers.
 */
async function loadSite() {
  const { reported } = await import('./node-register.mjs');
  // Registered after node-register.mjs, so Node asks these hooks first.
  register('./style-hooks.mjs', import.meta.url);
  const { STAND_IN } = await import('./style-hooks.mjs');
  const names = [
    'map/basemap/style.ts',
    'map/basemap/ids.ts',
    'map/basemap/us-geo.ts',
    'map/basemap/state-names.ts',
    'map/basemap/home-names.ts',
    'map/basemap/limits.ts',
    'map/basemap/openfreemap.ts',
    'map/basemap/fonts.ts',
    'map/basemap/dots.ts',
    'map/basemap/mask/format.ts',
    'theme/themes.ts',
    'theme/css.ts',
  ];
  const site = {};
  for (const name of names) {
    const file = join(SITE, ...name.split('/'));
    try {
      site[name] = await import(pathToFileURL(file).href);
    } catch (error) {
      throw new Stop(EXIT_CANNOT_LOAD, `${repoPath(file)}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const outside = new Set();
  for (const message of reported()) {
    const paths = message.kind === 'load' ? [message.path] : [message.from, message.to];
    for (const path of paths) {
      let real = path;
      try {
        real = realpathSync(path);
      } catch {
        // A path that is not there is judged as written.
      }
      if (!repoPath(real).startsWith('web/src/')) outside.add(repoPath(real));
    }
  }
  if (outside.size > 0) {
    throw new Stop(EXIT_OUTSIDE_WATCH, `loaded from outside web/src, which the words watch does not cover:\n  ${[...outside].sort().join('\n  ')}`);
  }
  return { site, STAND_IN };
}

/**
 * The site's look() (index.ts), restated: index.ts imports maplibre-gl, so it cannot load in
 * plain Node. `token` reads the theme's custom properties as the page's computed style
 * would: a property that is not set reads as '' and takes the fallback. Restated line for
 * line; the sha256 of the site's lines is compared with style-native.json's.
 */
function restatedLook(token, paletteTokens) {
  const hairline = Number.parseFloat(token('--hairline', '1px'));
  return {
    hairline: Number.isFinite(hairline) && hairline > 0 ? hairline : 1,
    phoneNames: token('--map-names', '') === 'phone',
    colors: {
      background: token('--bg', '#000'),
      land: token('--land', '#000'),
      outline: token('--line-outline', '#6b6b6b'),
      state: token('--line-state', '#2a2a2a'),
      label: token('--map-label', token('--text-2', '#a3a3a3')),
      labelDim: token('--map-label-dim', token('--text-3', '#6b6b6b')),
      labelBright: token('--text-1', '#f5f5f5'),
      building: token('--surface-2', '#111'),
      buildingEdge: token('--border-1', '#1f1f1f'),
      palette: paletteTokens(token),
    },
  };
}

/** The site's own lines of look(), from its first line to the closing brace. */
function siteLookLines() {
  const lines = readFileSync(join(REPO, ...LOOK_FILE.split('/')), 'utf8').split('\n');
  const start = lines.findIndex((line) => line === LOOK_START);
  if (start < 0) throw new Stop(EXIT_DIFFERS, `${LOOK_FILE} has no line '${LOOK_START}': restate the site's look() again`);
  const end = lines.findIndex((line, index) => index > start && line === '}');
  if (end < 0) throw new Stop(EXIT_DIFFERS, `${LOOK_FILE}: look() has no closing brace`);
  return { text: `${lines.slice(start, end + 1).join('\n')}\n`, from: start + 1, to: end + 1 };
}

/**
 * The custom properties a theme's page holds on a phone: the theme's own (css.ts
 * themeProperties), then the phone rules (css.ts PHONE, and index.html's for Midnight): the
 * lines a step clearer, and --map-names: phone; and the page's own --hairline at the phone's
 * screen scale (pageHairline), which no theme sets, so the page's value is the one look()
 * reads there.
 */
function phoneProperties(theme, css, hairline) {
  const props = new Map(css.themeProperties(theme));
  props.set('--line-outline', theme.tokens.lineOutlinePhone);
  props.set('--line-state', theme.tokens.lineStatePhone);
  props.set('--map-names', 'phone');
  if (!props.has('--hairline')) props.set('--hairline', hairline);
  return props;
}

/**
 * The page whose own rules set --hairline: look() reads it from the page's computed style
 * (index.ts), and index.html sets it on :root, then again for dense screens with
 * min-resolution rules.
 */
const PAGE_FILE = 'web/index.html';
/**
 * The screen scale the styles are made for. One style serves every window of
 * map-windows.json, and every one is a 3x screen: the iPhone 17 Pro, and the Duo closed and
 * open (ios/README.md, "Its sizes"). At 3 dppx the site's own rules give its hairline
 * (part 1's final panel, B1).
 */
const PAGE_SCALE = 3;

/**
 * The page's --hairline at PAGE_SCALE, by the cascade of index.html's own rules: each
 * declaration in its style blocks, in document order, on :root alone or on :root inside one
 * @media (min-resolution: Ndppx); a rule whose N is at most the scale applies, and the last
 * one that applies wins. A --hairline anywhere else in the page, or in a shape this does not
 * read, stops the export, so a change on the site is seen here and never read half.
 */
function pageHairline() {
  const html = readFileSync(join(REPO, ...PAGE_FILE.split('/')), 'utf8');
  const lineOf = (offset) => html.slice(0, offset).split('\n').length;
  const stop = (why) => new Stop(EXIT_DIFFERS, `${PAGE_FILE}: ${why}; read the page's --hairline rules again in export-style.mjs pageHairline`);
  const rules = [];
  for (const block of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)) {
    const start = block.index + block[0].indexOf('>') + 1;
    // Comments blanked to spaces, so every offset is still the page's.
    const css = block[1].replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
    const stack = [];
    let from = 0;
    const declaration = (to) => {
      const text = css.slice(from, to).trim();
      const found = /^--hairline\s*:\s*([\s\S]*)$/.exec(text);
      if (found === null) return;
      const line = lineOf(start + from + css.slice(from, to).indexOf('--hairline'));
      const value = /^(\d+(?:\.\d+)?)px$/.exec(found[1].trim());
      if (value === null) throw stop(`line ${line} sets --hairline to '${found[1].trim()}', not a number of px`);
      const where = stack.map((prelude) => prelude.replace(/\s+/g, ' '));
      let least = 0;
      if (where.length === 2 && where[1] === ':root') {
        const media = /^@media \(min-resolution: (\d+(?:\.\d+)?)dppx\)$/.exec(where[0]);
        if (media === null) throw stop(`line ${line} sets --hairline under '${where.join(' { ')}'`);
        least = Number(media[1]);
      } else if (!(where.length === 1 && where[0] === ':root')) {
        throw stop(`line ${line} sets --hairline under '${where.join(' { ')}'`);
      }
      rules.push({ line, least, value: `${value[1]}px` });
    };
    for (let i = 0; i < css.length; i += 1) {
      const c = css[i];
      if (c === '{') {
        stack.push(css.slice(from, i).trim());
        from = i + 1;
      } else if (c === ';') {
        declaration(i);
        from = i + 1;
      } else if (c === '}') {
        declaration(i);
        if (stack.pop() === undefined) throw stop(`a closing brace at line ${lineOf(start + i)} closes nothing`);
        from = i + 1;
      }
    }
    if (stack.length > 0) throw stop(`a style block from line ${lineOf(start)} leaves ${stack.length} braces open`);
  }
  const written = [...html.matchAll(/--hairline\s*:/g)].length;
  if (written !== rules.length) throw stop(`${written} --hairline declarations in the page, ${rules.length} of them read in its style blocks`);
  const applied = rules.filter((rule) => rule.least <= PAGE_SCALE);
  if (applied.length === 0 || applied[0].least !== 0) throw stop('no :root rule sets --hairline for every screen');
  const value = applied[applied.length - 1].value;
  const read = rules.map((rule) => `:${rule.line} ${rule.least === 0 ? ':root' : `min-resolution ${rule.least}dppx`} ${rule.value}`);
  return { value, line: `hairline: ${value} at ${PAGE_SCALE}x, the page's own rules (${PAGE_FILE} ${read.join('; ')}); the last that applies wins` };
}

function tokenReader(props) {
  return (name, fallback) => {
    const value = props.has(name) ? String(props.get(name)).trim() : '';
    return value === '' ? fallback : value;
  };
}

// The replacements (style-native.json's rows; SPEC r6 2.2's table) -------------------------
//
// Each takes the style and its row and changes the style in place. A row's layers and
// sources are named in style-native.json; each function refuses a style that does not look
// as the row says, so a change on the site shows here and is not exported half-replaced.

/** Whether an expression reads feature state. */
function readsFeatureState(value) {
  return JSON.stringify(value).includes('"feature-state"');
}

/** Row 1: the `case` on feature state taken out of each opacity, leaving the site's own stops. */
function withoutFeatureState(value) {
  if (!Array.isArray(value)) return value;
  if (value[0] === 'case' && readsFeatureState(value)) {
    if (value.length !== 4 || !readsFeatureState(value[1]) || readsFeatureState(value[3])) {
      throw new Stop(EXIT_DIFFERS, `row 1: a 'case' on feature state that is not [case, <feature state>, 0, <the site's stop>]: ${JSON.stringify(value).slice(0, 200)}`);
    }
    return withoutFeatureState(value[3]);
  }
  return value.map(withoutFeatureState);
}

function layerOf(style, id, row) {
  const layer = style.layers.find((one) => one.id === id);
  if (layer === undefined) throw new Stop(EXIT_DIFFERS, `row ${row}: the style has no layer '${id}'`);
  return layer;
}

function sourceOf(style, id, row) {
  const source = style.sources[id];
  if (source === undefined) throw new Stop(EXIT_DIFFERS, `row ${row}: the style has no source '${id}'`);
  return source;
}

/** Puts a source into the style right after another, keeping the site's order for the rest. */
function addSourceAfter(style, after, id, source) {
  const entries = Object.entries(style.sources);
  const at = entries.findIndex(([key]) => key === after);
  entries.splice(at + 1, 0, [id, source]);
  style.sources = Object.fromEntries(entries);
}

/** A token's light or dark value in Tokens.swift, as the engine reads a color: "#1d9be6". */
function tokenColor(name, appearance) {
  const found = new RegExp(`case \\.${name}:\\s*return TokenPair\\(light: 0x([0-9A-F]{6}), dark: 0x([0-9A-F]{6})\\)`).exec(readFileSync(TOKENS_SWIFT, 'utf8'));
  if (found === null) throw new Stop(EXIT_DIFFERS, `row 6: ${repoPath(TOKENS_SWIFT)} has no plain pair for the token '${name}'`);
  return `#${found[appearance === 'dark' ? 2 : 1].toLowerCase()}`;
}

/**
 * Row 6's sizes, in points by zoom, from the approved draft-3 map (map-full-light.html, at zoom
 * 12 or so; app.css): a school's light is a 12 point dot of its status's color in a 2.2 point
 * white ring, in a halo of the same color 7 points wider at 0.2 (`.sdot.closed`, :254), and
 * at night a glow with no ring; the chosen school's a 16 point one in a 3 point ring and a halo
 * 10 points wider (`.mk.closed .core`, :230-237), or in ink where nothing lights it. The draft
 * draws one town; farther out each is smaller. circle-radius holds the fill alone: the ring is
 * drawn outside it. Out from zoom 6 a light's glow, and how strong both circles are, are FAR's.
 */
const byZoom = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
const LIGHT_SIZES = {
  light: { core: byZoom(2, 0.9, 4, 1.5, 6, 2.6, 9, 4.4, 12, 6, 16, 8), dotOpacity: byZoom(2, 0.5, 5, 0.85, 7, 1), ring: byZoom(6, 0, 8, 0.9, 12, 2.2), halo: byZoom(2, 2.6, 4, 4, 6, 6.2, 9, 10, 12, 13, 16, 17), haloOpacity: byZoom(2, 0.04, 5, 0.12, 8, 0.2), haloBlur: 0 },
  dark: { core: byZoom(2, 0.9, 4, 1.4, 6, 2.5, 9, 4.2, 12, 6, 16, 8), dotOpacity: byZoom(2, 0.5, 5, 0.85, 7, 1), ring: 0, halo: byZoom(2, 4, 4, 6.5, 6, 10, 9, 16, 12, 22, 16, 28), haloOpacity: byZoom(2, 0.08, 5, 0.3, 8, 0.55), haloBlur: 1 },
};
const CHOSEN_SIZES = {
  light: { core: byZoom(2, 4, 6, 5, 12, 8), dotOpacity: 1, ring: byZoom(2, 2, 12, 3), halo: byZoom(2, 11, 6, 13, 12, 18), haloOpacity: 0.2, haloBlur: 0 },
  dark: { core: byZoom(2, 4, 6, 5, 12, 8), dotOpacity: 1, ring: byZoom(2, 1.8, 12, 2.5), halo: byZoom(2, 18, 6, 22, 12, 30), haloOpacity: 0.55, haloBlur: 1 },
};
/**
 * The ring round the school whose card a tap has opened (lead R37): in ink, a little clear of its
 * light, or of its dot or the chosen school's marker, at every zoom.
 */
const RING_SIZES = { radius: byZoom(2, 6, 6, 9, 12, 13, 16, 15), width: byZoom(2, 1.8, 12, 2.5) };
/**
 * The statuses' colors by the closings file's codes 0 to 3, then the three steps of tomorrow's chances
 * (SnowlightCore's ChanceStep, codes 4 to 6), then the color of no light.
 */
const byLight = (appearance, none) => ['match', ['get', 'light'], ...['closed', 'delayed', 'remote', 'early', 'chanceLo', 'chance', 'chanceInk'].flatMap((name, code) => [code, tokenColor(name, appearance)]), none];

/**
 * Row 6, out from zoom 6: the lights as the site's look there (web/src/map/glow/curves.ts), where one alone is a soft glow
 * some 5 points wide over the whole country and 17 at zoom 4, and thousands are one field of light. Light adds up on the site
 * and is then toned down; here circles are laid over each other, and glows as wide as one alone needs would make a storm one
 * blot. So each light is drawn by how many stand near it (`near`, SnowlightCore's State/LightCrowd.swift: 0 for one alone, 2
 * more each time there are twice as many): `shown` is how much of its color all the glows together leave over the ground where
 * the lights stand so close, of which each gives its share, and `slim` how wide its glow is against that of one alone.
 * Over the glows each light has its point, `alone` strong for one alone, at most `point`, and where they lie close no stronger
 * than makes `points` of them (a depth, as -ln(1 - opacity)). A town closed alone keeps the wide glow, up to some 90 schools: only a
 * storm fills the squares the crowd is counted over. Whole zooms, since the engine works a size that hangs on the light
 * itself out at whole zooms, and goes straight between them. From zoom 6 in the lights are LIGHT_SIZES', whatever stands near.
 *
 * One alone was measured against the site's in the dark look (Dec 28, 2026). By day the site shows next to nothing of one, so by day
 * the app gives it the night's width and as much ink as the night has light.
 */
const FAR = {
  near: [0, 8, 13, 16, 20, 24],
  points: 0.5,
  /** A point weaker than this is left out: a screen has 256 steps of a color, and hundreds of fainter ones on one spot come out in another color. */
  faint: 0.03,
  zooms: {
    2: { glow: 4.1, alone: 0, point: 0.25 },
    3: { glow: 7.5, alone: 0, point: 0.3 },
    4: { glow: 15, alone: 0, point: 0.35 },
    5: { glow: 18.5, alone: 0.13, point: 0.4, slim: [1, 1, 0.9, 0.65, 0.4, 0.25], shown: { light: [0.5, 0.44, 0.46, 0.52, 0.7, 0.82], dark: [0.44, 0.4, 0.45, 0.5, 0.7, 0.82] } },
  },
  slim: [1, 1, 0.85, 0.55, 0.28, 0.15],
  shown: { light: [0.48, 0.52, 0.6, 0.62, 0.78, 0.86], dark: [0.41, 0.5, 0.6, 0.62, 0.78, 0.86] },
  /**
   * The glow's softness (circle-blur) halfway in to zoom 6, from 1 at zoom 5. A size halfway between two zooms and a strength
   * halfway make more light than the site has there; a softer glow of the same size has less of it at its edge.
   */
  halfway: { light: 0.8, dark: 1.25 },
  /** An early dismissal's green is darker in the app than on the site: by night its light is this much stronger. */
  early: { light: 1, dark: 1.2 },
};
/**
 * The net LightCrowd counts on, in squares across the world, the highest number it gives, and on how many of its squares the
 * lights stand that make a light's number.
 */
const CROWD = { across: 512, most: 24 };
const CROWD_SQUARES = 3.3;
/** The light of a circle that eases from its middle to its edge, as the engine draws a blur of 1: that of so many squares of its radius. */
const SOFT = 0.942;

/** A light far out, at a whole zoom and in a crowd: its glow's radius, its glow's strength and its point's. */
function farLight(zoom, near, appearance) {
  const far = { ...FAR, ...FAR.zooms[zoom] };
  const at = (values) => sizeAt(['interpolate', ['linear'], ['get', 'near'], ...FAR.near.flatMap((stop, i) => [stop, values[i]])], near);
  const lights = 2 ** (near / 2);
  const room = CROWD_SQUARES * ((512 * 2 ** zoom) / CROWD.across) ** 2;
  const glow = far.glow * at(far.slim);
  const glows = 1 + ((lights - 1) * SOFT * glow ** 2) / room;
  const points = (lights * Math.PI * sizeAt(LIGHT_SIZES[appearance].core, zoom) ** 2) / room;
  const share = 1 - Math.exp(-far.points / points);
  const point = share < far.faint ? 0 : Math.min(far.point, share);
  return { glow, strength: 1 - (1 - at(far.shown[appearance])) ** (1 / glows), point: far.alone + (point - far.alone) * Math.min(1, near / 8) };
}

/** LIGHT_SIZES with FAR's lights in it: from zoom 6 in, to the last digit, what it was. */
function lightSizes(appearance) {
  const sizes = LIGHT_SIZES[appearance];
  const nears = Array.from({ length: CROWD.most + 1 }, (_, i) => i);
  const zooms = Object.keys(FAR.zooms).map(Number);
  const farOut = (value, part, digits, more = (size) => size) => {
    const byCrowd = (zoom) => ['interpolate', ['linear'], ['get', 'near'], ...nears.flatMap((near) => [near, Number(farLight(zoom, near, appearance)[part].toFixed(digits))])];
    const from6 = value.slice(3).flatMap((stop, i, stops) => (i % 2 === 0 && stop > 6 ? [stop, stops[i + 1]] : []));
    return byZoom(...zooms.flatMap((zoom) => [zoom, more(byCrowd(zoom))]), 6, sizeAt(value, 6), ...from6);
  };
  const early = FAR.early[appearance];
  const strength = (size) => (early === 1 ? size : ['*', ['match', ['get', 'light'], 3, early, 1], size]);
  return {
    ...sizes,
    halo: farOut(sizes.halo, 'glow', 2),
    haloOpacity: farOut(sizes.haloOpacity, 'strength', 3, strength),
    // A glow has no edge far out, by day neither.
    haloBlur: byZoom(5, 1, 5.5, FAR.halfway[appearance], 6, sizes.haloBlur),
    dotOpacity: farOut(sizes.dotOpacity, 'point', 3, strength),
  };
}

/** Holds the two numbers of LightCrowd.swift to CROWD. */
function heldCrowd() {
  const text = readFileSync(LIGHT_CROWD_SWIFT, 'utf8');
  for (const [name, value] of Object.entries(CROWD)) {
    if (!text.includes(`static let ${name} = ${String(value)}\n`)) throw new Stop(EXIT_DIFFERS, `row 6: ${repoPath(LIGHT_CROWD_SWIFT)}'s '${name}' is not ${String(value)}`);
  }
}

/** The light of one closed school alone on the site by night, by zoom, in points of its whole color, measured Dec 28, 2026. */
const SITE_ALONE = { 2: 7.6, 3: 22.7, 4: 84.4, 5: 150.2 };

/**
 * Holds FAR to what it is for: one alone has the site's light, a town closed alone, of up to some 90 schools, a glow about as wide,
 * and a storm's lights are narrow and leave some of the ground in sight, so that they are a field of lights and no blot.
 */
function heldFar(appearance) {
  for (const [zoom, site] of Object.entries(SITE_ALONE)) {
    const { shown } = { ...FAR, ...FAR.zooms[zoom] };
    if (Math.max(...shown[appearance]) > 0.9) throw new Stop(EXIT_DIFFERS, `row 6: at zoom ${zoom} lights close together hide more than nine tenths of the ground in ${appearance}`);
    const one = farLight(Number(zoom), 0, appearance);
    const light = SOFT * one.strength * one.glow ** 2 + one.point * Math.PI * sizeAt(LIGHT_SIZES[appearance].core, Number(zoom)) ** 2;
    if (light < site * 0.85 || light > site * (appearance === 'dark' ? 1.15 : 1.4)) throw new Stop(EXIT_DIFFERS, `row 6: one light alone at zoom ${zoom} has ${light.toFixed(1)} points of light in ${appearance}, and the site's has ${String(site)}`);
    for (let near = 1; near <= 13; near += 1) {
      const { glow } = farLight(Number(zoom), near, appearance);
      if (glow < one.glow * 0.8) throw new Stop(EXIT_DIFFERS, `row 6: at zoom ${zoom} a town whose lights have ${String(near)} near is drawn ${(glow / one.glow).toFixed(2)} times as wide as one light alone`);
    }
    for (let near = 20; near <= CROWD.most; near += 1) {
      const { glow } = farLight(Number(zoom), near, appearance);
      if (glow > one.glow * 0.45) throw new Stop(EXIT_DIFFERS, `row 6: at zoom ${zoom} a storm's lights, with ${String(near)} near, are drawn ${(glow / one.glow).toFixed(2)} times as wide as one light alone`);
    }
  }
}

/** Two circle layers, the halo under the dot, over one source of points that each say their light. */
function lightLayers(ids, source, sizes, appearance, none, ring) {
  const color = byLight(appearance, none);
  return [
    { id: ids[0], type: 'circle', source, paint: { 'circle-radius': sizes.halo, 'circle-color': color, 'circle-opacity': sizes.haloOpacity, 'circle-blur': sizes.haloBlur, 'circle-pitch-alignment': 'map' } },
    { id: ids[1], type: 'circle', source, paint: { 'circle-radius': sizes.core, 'circle-color': color, 'circle-opacity': sizes.dotOpacity, 'circle-stroke-color': ring, 'circle-stroke-width': sizes.ring, 'circle-pitch-alignment': 'map' } },
  ];
}

/** A size by zoom, as the engine works it out: straight between two stops, and an end stop's beyond it. */
function sizeAt(value, zoom) {
  if (typeof value === 'number') return value;
  const stops = value.slice(3);
  if (zoom <= stops[0]) return stops[1];
  for (let i = 2; i < stops.length; i += 2) {
    if (zoom <= stops[i]) return stops[i - 1] + ((stops[i + 1] - stops[i - 1]) * (zoom - stops[i - 2])) / (stops[i] - stops[i - 2]);
  }
  return stops[stops.length - 1];
}

/** Row 7: how far in from their first zoom the dots are whole, in zooms. */
const DUST_WHOLE_AFTER = 0.25;

/**
 * Row 7: the radius that gives a dot of this engine as much light as the site's has. Both ease a dot's edge out over device
 * pixels: this engine over the last one inside the radius, the site over that one and up to one more past it (dots.ts,
 * SCHOOL_DOT_SOFTNESS). A dot of the site's own radius would be a third weaker here, far out, where it is some five pixels wide.
 * An edge as wide as `wide` whose middle is `at` from the dot's gives the light of a disc of the area pi (at^2 + wide^2 / 20).
 */
function radiusOfAsMuchLight(radius, softness) {
  const wide = 1 + softness;
  const at = radius * PAGE_SCALE + softness - wide / 2;
  return Number(((0.5 + Math.sqrt(at ** 2 + (wide ** 2 - 1) / 20)) / PAGE_SCALE).toFixed(2));
}

/** The three channels of a color, each 0 to 255: of #rrggbb, or it stops. */
function channels(value, where) {
  const found = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
  if (found === null) throw new Stop(EXIT_DIFFERS, `${where}: a color that is not #rrggbb: ${JSON.stringify(value)}`);
  return found.slice(1).map((part) => parseInt(part, 16));
}

/**
 * Row 7: the color of a dot on the land by zoom, as [zoom, #rrggbb] stops, as the site's two layers give it. Its dust lays a
 * dot on black by night and on white by day, and keeps the brighter, by day the darker, of that and the map (web/src/map/glow/
 * dust.ts): on the day's land, which is not white, a dot shows only once it is darker than the land, a little past the first
 * zoom, and is lighter than one laid on the land. From `tilesFrom` in the site's tiles draw it too, laid on the land. Channel
 * by channel; and a stop more where each channel leaves the land's.
 */
function dotOnLand({ land, dust, byDay, strengths, strengthAt, tilesFrom }) {
  const [ground, dot] = [channels(land, 'row 7'), channels(dust, 'row 7')];
  const under = byDay ? 255 : 0;
  const kept = byDay ? Math.min : Math.max;
  const leaves = ground.map((part, at) => (under - part) / (under - dot[at])).filter((strength) => strength > 0 && strength < strengthAt(tilesFrom));
  const zoomOf = (strength) => {
    const at = strengths.findIndex(([, value]) => value >= strength);
    const [[z0, v0], [z1, v1]] = [strengths[at - 1], strengths[at]];
    return Number((z0 + ((z1 - z0) * (strength - v0)) / (v1 - v0)).toFixed(2));
  };
  const zooms = [...new Set([...strengths.map(([zoom]) => zoom), ...leaves.map(zoomOf)])].sort((a, b) => a - b);
  return zooms.map((zoom) => {
    const laid = (part, on) => on + (part - on) * strengthAt(zoom);
    const parts = dot.map((part, at) => kept(laid(part, under), zoom < tilesFrom ? ground[at] : laid(part, ground[at])));
    return [zoom, `#${parts.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`];
  });
}

/** Holds a table of SnowlightCore's State/MapMarks.swift to a mark's radius and ring as drawn, from the first zoom it is drawn at. */
function heldMarks(name, radius, ring) {
  const found = new RegExp(`static let ${name}: \\[\\(zoom: Double, radius: Double\\)\\] = \\[(.*)\\]`).exec(readFileSync(MAP_MARKS_SWIFT, 'utf8'));
  if (found === null) throw new Stop(EXIT_DIFFERS, `row 6: ${repoPath(MAP_MARKS_SWIFT)} has no table '${name}'`);
  const table = ['interpolate', ['linear'], ['zoom'], ...[...found[1].matchAll(/\(([0-9.]+), ([0-9.]+)\)/g)].flatMap((stop) => [Number(stop[1]), Number(stop[2])])];
  for (let zoom = table[3]; zoom <= 22; zoom += 0.25) {
    const drawn = sizeAt(radius, zoom) + sizeAt(ring, zoom);
    if (!(Math.abs(sizeAt(table, zoom) - drawn) < 1e-9)) throw new Stop(EXIT_DIFFERS, `row 6: ${repoPath(MAP_MARKS_SWIFT)}'s '${name}' is ${String(sizeAt(table, zoom))} at zoom ${String(zoom)}, and it is drawn ${String(drawn)}`);
  }
}

const REPLACE = {
  /** Row 1: no feature state (marked on iOS with issue #1698). */
  1(style, row) {
    for (const id of row.layers) {
      const layer = layerOf(style, id, row.row);
      let changed = false;
      for (const group of ['layout', 'paint']) {
        for (const [key, value] of Object.entries(layer[group] ?? {})) {
          if (!readsFeatureState(value)) continue;
          layer[group][key] = withoutFeatureState(value);
          changed = true;
        }
      }
      if (!changed) throw new Stop(EXIT_DIFFERS, `row 1: '${id}' reads no feature state`);
    }
  },
  /**
   * Row 2 (step 3b2): no glyphs key on the site, whose labels are drawn from the page's own Geist
   * faces. The style's font-faces names, for each of the site's two families (MAP_FONTS), its
   * bundled font by a snowlight-resource:/Fonts/ URL, with the ranges map-font-advances.json
   * holds (make-map-fonts.sh: the font package's own unicode.json lists, latin-ext with U+0020
   * before it and then latin, as fonts.ts adds them, each single code point made two-ended,
   * since the engine's parser keeps only a range with a '-' in it). Each font joins the site's
   * two files, so its one entry carries both lists. Every family a layer's text-font names
   * must be one of the two.
   */
  2(style, row, site) {
    const { MAP_FONTS } = site['map/basemap/fonts.ts'];
    if (!sameJson(Object.keys(MAP_FONTS), Object.keys(FONT_FILES))) {
      throw new Stop(EXIT_DIFFERS, `row 2: the site's map families are ${Object.keys(MAP_FONTS).join(', ')}, but the bundled fonts are for ${Object.keys(FONT_FILES).join(', ')}`);
    }
    const { ranges } = readJson(FONT_ADVANCES);
    if (!Array.isArray(ranges) || ranges.length === 0 || ranges.some((range) => typeof range !== 'string' || !/^U\+[0-9A-F]{4,6}-[0-9A-F]{4,6}$/.test(range))) {
      throw new Stop(EXIT_DIFFERS, `row 2: ${repoPath(FONT_ADVANCES)} holds no ranges, or one that is not two-ended (U+XXXX-YYYY)`);
    }
    if ('font-faces' in style || 'glyphs' in style) throw new Stop(EXIT_DIFFERS, "row 2: the site's style already has font-faces or a glyphs key");
    const families = new Set(Object.values(MAP_FONTS));
    for (const layer of style.layers) {
      const font = layer.layout?.['text-font'];
      if (font === undefined) continue;
      if (!Array.isArray(font) || font.length !== 1 || !families.has(font[0])) {
        throw new Stop(EXIT_DIFFERS, `row 2: '${layer.id}' names the fonts ${JSON.stringify(font)}, not one of the site's map families ${[...families].join(', ')}`);
      }
    }
    style['font-faces'] = Object.fromEntries(
      Object.entries(MAP_FONTS).map(([key, family]) => [family, [{ url: FONT_URL(FONT_FILES[key]), 'unicode-range': [...ranges] }]]),
    );
  },
  /** Row 3: the street tiles by a placeholder template, with the site's zooms and attribution. */
  3(style, row, site) {
    for (const id of row.sources) {
      const source = sourceOf(style, id, row.row);
      const scheme = `${site['map/basemap/openfreemap.ts'].OPENFREEMAP_PROTOCOL}://`;
      if (source.type !== 'vector' || !Array.isArray(source.tiles) || source.tiles.length !== 1 || !source.tiles[0].startsWith(scheme)) {
        throw new Stop(EXIT_DIFFERS, `row 3: '${id}' is not one vector source with one ${scheme} tile template`);
      }
      source.tiles = [`${TILES}{z}/{x}/{y}`];
    }
  },
  /** Row 4 (a): layers 18 and 19 read the native mask archive, a source of their own. */
  '4a'(style, row, site) {
    const { MASK_LAYER, BORDER_LAYER } = site['map/basemap/mask/format.ts'];
    const street = site['map/basemap/ids.ts'].BASEMAP_IDS.openFreeMapSource;
    for (const id of row.layers) {
      const layer = layerOf(style, id, row.row);
      if (layer.source !== street || ![MASK_LAYER, BORDER_LAYER].includes(layer['source-layer'])) {
        throw new Stop(EXIT_DIFFERS, `row 4a: '${id}' does not read the street tiles' ${MASK_LAYER} or ${BORDER_LAYER}`);
      }
      layer.source = row.newSource;
    }
    addSourceAfter(style, street, row.newSource, { type: 'vector', url: `pmtiles://${STYLE_URL('us-mask-native.pmtiles')}` });
  },
  /** Row 4 (b), L8: the street tiles' place names kept within the bundled US land outline. */
  '4b'(style, row, site, geo) {
    const street = site['map/basemap/ids.ts'].BASEMAP_IDS.openFreeMapSource;
    const named = style.layers.filter((layer) => layer.type === 'symbol' && layer.source === street).map((layer) => layer.id);
    if (!sameJson([...named].sort(), [...row.layers].sort())) {
      throw new Stop(EXIT_DIFFERS, `row 4b names ${row.layers.join(', ')}, but the street tiles' symbol layers are ${named.join(', ')}`);
    }
    for (const id of row.layers) {
      const layer = layerOf(style, id, row.row);
      const within = ['within', geo.land];
      layer.filter = layer.filter === undefined ? within : ['all', layer.filter, within];
    }
  },
  /** Row 5: the school archive by a placeholder `pmtiles` URL; the school names hidden until S3. */
  5(style, row) {
    for (const id of row.sources) {
      const source = sourceOf(style, id, row.row);
      if (source.type !== 'vector') throw new Stop(EXIT_DIFFERS, `row 5: '${id}' is not a vector source`);
      style.sources[id] = { type: 'vector', url: `pmtiles://${SCHOOLS}` };
    }
    for (const id of row.layers) {
      const layer = layerOf(style, id, row.row);
      layer.layout = { ...(layer.layout ?? {}), visibility: 'none' };
    }
  },
  /**
   * Row 10, the export's half: the state names read a source of their own, and the layer's
   * filter and size test the feature's numeric id against an empty list where the site's
   * test the name, so no state name is drawn in part 1.
   */
  10(style, row, site) {
    const cities = site['map/basemap/ids.ts'].BASEMAP_IDS.usCitySource;
    const source = copyOf(sourceOf(style, cities, row.row));
    delete source.filter;
    source.data = STYLE_URL('us-state-names.json');
    addSourceAfter(style, cities, row.newSource, source);
    const NAME = ['coalesce', ['get', 'name'], ''];
    for (const id of row.layers) {
      const layer = layerOf(style, id, row.row);
      if (layer.source !== cities) throw new Stop(EXIT_DIFFERS, `row 10: '${id}' does not read '${cities}'`);
      layer.source = row.newSource;
      let swapped = 0;
      const byId = (value) => {
        if (!Array.isArray(value)) return value;
        if (value[0] === 'in' && sameJson(value[1], NAME)) {
          if (!sameJson(value[2], ['literal', []])) throw new Stop(EXIT_DIFFERS, `row 10: '${id}' names states: ${JSON.stringify(value[2])}`);
          swapped += 1;
          return ['in', ['id'], ['literal', []]];
        }
        return value.map(byId);
      };
      layer.filter = byId(layer.filter);
      layer.layout['text-size'] = byId(layer.layout['text-size']);
      if (swapped !== row.swaps) throw new Stop(EXIT_DIFFERS, `row 10: '${id}' tests the name ${swapped} times, not ${row.swaps}`);
      if (JSON.stringify(layer).includes('"name"]')) throw new Stop(EXIT_DIFFERS, `row 10: '${id}' still reads a name`);
    }
  },
  /**
   * Row 6: the lights, two circle layers over a source the app fills (Map/MapHost.swift), put
   * where the site's own layer for this look is (glow-slot in the dark, over the names of the
   * national view; glow-slot-flat in the light, under them); and the chosen school's, over all.
   */
  6(style, row, site, geo, appearance) {
    const [dark, light] = row.layers;
    const slot = appearance === 'dark' ? dark : light;
    layerOf(style, slot, row.row);
    const last = Object.keys(style.sources).at(-1);
    addSourceAfter(style, last, row.newSources[0], { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, maxzoom: 12 });
    addSourceAfter(style, row.newSources[0], row.newSources[1], { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, maxzoom: 12 });
    addSourceAfter(style, row.newSources[1], row.newSources[2], { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, maxzoom: 12 });
    const [halo, dot, chosenHalo, chosenDot, tappedRing] = row.newLayers;
    const ring = '#ffffff';
    const at = style.layers.findIndex((layer) => layer.id === slot);
    style.layers.splice(at + 1, 0, ...lightLayers([halo, dot], row.newSources[0], lightSizes(appearance), appearance, tokenColor('closed', appearance), ring));
    const ink = tokenColor('ink', appearance);
    style.layers.push(...lightLayers([chosenHalo, chosenDot], row.newSources[1], CHOSEN_SIZES[appearance], appearance, ink, appearance === 'dark' ? ['match', ['get', 'light'], [0, 1, 2, 3], ring, '#000000'] : ring));
    style.layers.push({
      id: tappedRing,
      type: 'circle',
      source: row.newSources[2],
      paint: { 'circle-radius': RING_SIZES.radius, 'circle-color': ink, 'circle-opacity': 0, 'circle-stroke-color': ink, 'circle-stroke-width': RING_SIZES.width, 'circle-pitch-alignment': 'map' },
    });
    // What a tap is judged by (SnowlightCore's MapMarks) is what is drawn: the pale look's lights and
    // marker with their rings, and the site's own dots.
    heldCrowd();
    heldFar(appearance);
    heldMarks('light', LIGHT_SIZES.light.core, LIGHT_SIZES.light.ring);
    heldMarks('chosen', CHOSEN_SIZES.light.core, CHOSEN_SIZES.light.ring);
    heldMarks('dot', layerOf(style, 'school-dots', row.row).paint['circle-radius'], 0);
  },
  /**
   * Row 7: the dust, every school's dot from the app's own list of their places, which the app puts in
   * (Map/SchoolDots.swift): one circle layer right under the archive's own dots, which the site's tiles hold from zoom 9.
   * How big and how bright a dot is, its color, and from which zoom there is any are the site's (dots.ts; css.ts,
   * --map-dust), whole: none at SCHOOL_DUST_FROM and further out, where only the schools lit today are on the map. Its
   * radius is a little more than the site's where the site's edge is softer than this engine can draw it (up to zoom 9).
   *
   * Where dots lie on each other the site keeps the strongest, and this engine would add them up: a city's middle came
   * out white. So a dot is not a see-through one in the dust's color but a whole one in the color that gives on the site's
   * land, and any number of them is no stronger than one. Only right after its first zoom is it see-through, while its
   * color is still the land's: over water nothing comes all at once. The archive's own dots come in from nothing at the
   * site's own first zoom to whole where the site's are whole, and no dot jumps as its tile comes.
   */
  7(style, row, site, geo, appearance, token) {
    const { SCHOOL_DOT_RADIUS, SCHOOL_DOT_OPACITY, SCHOOL_DOT_SOFTNESS, SCHOOL_DOTS_FROM, SCHOOL_DUST_FROM, dotAt } = site['map/basemap/dots.ts'];
    const [below, dots] = row.layers.map((id) => layerOf(style, id, row.row));
    const [source] = row.newSources;
    if (dotAt(SCHOOL_DOT_OPACITY, SCHOOL_DUST_FROM) !== 0) throw new Stop(EXIT_DIFFERS, `row 7: the site's dots are not at nothing where they begin, at zoom ${SCHOOL_DUST_FROM}: they would come all at once`);
    // A tile further out than zoom 5 is fuller than the engine draws (SchoolDotsTests, testNoTileIsTooFull): whole states would be empty.
    if (SCHOOL_DUST_FROM < 5) throw new Stop(EXIT_DIFFERS, `row 7: the site's dots begin at zoom ${SCHOOL_DUST_FROM}, where one of the engine's tiles holds more of them than it draws`);
    const dust = token('--map-dust', dots.paint['circle-color']);
    const land = layerOf(style, 'us-land', row.row).paint['fill-color'];
    const strengthAt = (zoom) => dotAt(SCHOOL_DOT_OPACITY, zoom);
    const colors = dotOnLand({ land, dust, byDay: token('--map-dust-blend', 'max') === 'min', strengths: SCHOOL_DOT_OPACITY, strengthAt, tilesFrom: dots.minzoom });
    const last = Object.keys(style.sources).at(-1);
    addSourceAfter(style, last, source, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    style.layers.splice(style.layers.indexOf(below), 0, {
      id: row.newLayers[0],
      type: 'circle',
      source,
      minzoom: SCHOOL_DUST_FROM,
      paint: {
        'circle-radius': byZoom(...SCHOOL_DOT_RADIUS.flatMap(([zoom, radius]) => [zoom, radiusOfAsMuchLight(radius, dotAt(SCHOOL_DOT_SOFTNESS, zoom))])),
        'circle-color': byZoom(...colors.flat()),
        'circle-opacity': byZoom(SCHOOL_DUST_FROM, 0, SCHOOL_DUST_FROM + DUST_WHOLE_AFTER, 1),
        'circle-pitch-alignment': 'map',
      },
    });
    for (const key of ['circle-opacity', 'circle-stroke-opacity']) {
      const value = dots.paint[key];
      if (value[3] !== dots.minzoom || value[4] !== dotAt(SCHOOL_DOT_OPACITY, dots.minzoom) || value[5] !== SCHOOL_DOTS_FROM || value[6] !== 1) throw new Stop(EXIT_DIFFERS, `row 7: '${dots.id}' does not start with the site's own curve in its ${key}: ${JSON.stringify(value)}`);
      value[4] = 0;
    }
  },
  /**
   * Row 16: every color as the engine's parser reads it. The site's Daylight theme writes its
   * street labels' halo as `rgb(r g b / a)`; the engine's parser splits a function's parts on
   * commas alone, and drops a layer whose color it cannot read.
   */
  16(style) {
    const native = (value) => {
      if (typeof value === 'string') {
        const found = /^rgb\((\d+) (\d+) (\d+)(?: \/ ([0-9.]+))?\)$/.exec(value);
        if (found === null) return value;
        return found[4] === undefined ? `rgb(${found.slice(1, 4).join(',')})` : `rgba(${found.slice(1, 5).join(',')})`;
      }
      if (Array.isArray(value)) return value.map(native);
      return value !== null && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, native(item)])) : value;
    };
    for (const layer of style.layers) if (layer.paint !== undefined) layer.paint = native(layer.paint);
  },
  /** Row 14: the GeoJSON sources' `filter` key dropped; the files are split beforehand. */
  14(style, row) {
    for (const id of row.sources) {
      const source = sourceOf(style, id, row.row);
      if (source.type !== 'geojson' || source.filter === undefined) throw new Stop(EXIT_DIFFERS, `row 14: '${id}' is not a GeoJSON source with a filter`);
      delete source.filter;
    }
  },
  /**
   * Row 15: each bundled file by a URL below the kit's resource folder. The site's style holds
   * the data itself; it must be the half of splitUsLines the file was written from.
   */
  15(style, row, site, geo) {
    for (const [id, file] of Object.entries(row.files)) {
      const source = sourceOf(style, id, row.row);
      if (!sameJson(source.data, geo.split[file])) throw new Stop(EXIT_DIFFERS, `row 15: the data of '${id}' is not the half of splitUsLines ${file} is written from`);
      source.data = STYLE_URL(file);
    }
  },
};

/** The rows the export applies, in the order it applies them. */
const APPLIED = ['1', '2', '3', '4a', '4b', '5', '6', '7', '10', '14', '15', '16'];

// The bundled geography ------------------------------------------------------------------

/**
 * The three geography files, made from the site's own bundled file by its splitUsLines, the
 * names split by kind: the city names numbered in their order, the state names by their place
 * in the site's namedStates, with the zooms each is named from.
 */
function geographyFiles(site) {
  const usGeo = site['map/basemap/us-geo.ts'];
  const style = site['map/basemap/style.ts'];
  const stateNames = site['map/basemap/state-names.ts'];
  const usLines = readJson(join(WEB, 'public', ...usGeo.US_LINES_FILE.split('/')));
  const usNames = readJson(join(WEB, 'public', ...usGeo.US_NAMES_FILE.split('/')));
  const [geometry, names] = style.splitUsLines(usLines);
  const named = stateNames.namedStates(stateNames.stateNamesOf(usNames));
  const place = new Map(named.map((state, index) => [state.name, index]));
  const cities = [];
  const states = [];
  for (const feature of names.features) {
    const kind = feature.properties.kind;
    if (kind === 'city') {
      cities.push({ type: feature.type, id: cities.length, properties: feature.properties, geometry: feature.geometry });
    } else if (kind === 'state-name') {
      const index = place.get(feature.properties.name);
      if (index === undefined) throw new Stop(EXIT_DIFFERS, `the state name '${feature.properties.name}' is not among the site's namedStates, so it has no place to be numbered by`);
      const { from, fromSmall } = named[index];
      states.push({ type: feature.type, id: index, properties: { ...feature.properties, fromSmall, from }, geometry: feature.geometry });
    } else {
      throw new Stop(EXIT_DIFFERS, `splitUsLines gave a name of kind '${kind}'`);
    }
  }
  const land = geometry.features.filter((feature) => feature.properties.kind === 'land');
  if (land.length !== 1) throw new Stop(EXIT_DIFFERS, `the bundled file has ${land.length} features of kind 'land', not one`);
  return {
    files: {
      'us-lines.json': geometry,
      'us-names.json': { type: 'FeatureCollection', features: cities },
      'us-state-names.json': { type: 'FeatureCollection', features: states },
    },
    usNames,
    named,
    usLinesData: usLines,
    split: { 'us-lines.json': geometry, 'us-names.json': names },
    land: land[0].geometry,
  };
}

/**
 * us-names.json and us-state-names.json together are the site's own us-names file, feature
 * for feature, less the fields the export adds; and the state table is the site's namedStates.
 */
function checkNames(geo) {
  const problems = [];
  const bare = (feature) => {
    const { id, ...rest } = feature;
    const properties = { ...rest.properties };
    if (feature.properties.kind === 'state-name') {
      delete properties.fromSmall;
      delete properties.from;
    }
    return { ...rest, properties };
  };
  const ours = [...geo.files['us-names.json'].features, ...geo.files['us-state-names.json'].features];
  const theirs = geo.usNames.features;
  for (const kind of ['city', 'state-name']) {
    const a = ours.filter((feature) => feature.properties.kind === kind).map(bare);
    const b = theirs.filter((feature) => feature.properties.kind === kind);
    if (!sameJson(a, b)) problems.push(`the ${kind} features differ from the site's own names file`);
  }
  if (ours.length !== theirs.length) problems.push(`${ours.length} name features, where the site's names file has ${theirs.length}`);
  geo.files['us-state-names.json'].features.forEach((feature) => {
    const state = geo.named[feature.id];
    if (state === undefined || state.name !== feature.properties.name || state.from !== feature.properties.from || state.fromSmall !== feature.properties.fromSmall) {
      problems.push(`the state table's entry ${feature.id} is not the site's namedStates entry`);
    }
  });
  if (geo.files['us-state-names.json'].features.length !== geo.named.length) problems.push('the state table does not hold every state the site names');
  return { problems, count: ours.length };
}

// The home cut ----------------------------------------------------------------------------

/**
 * The names the screen's edges would cut at each window's home view (row 10, step 3b1), as
 * the site works them out (index.ts cutAtHome): the site's viewLimits with the window's
 * insets as its padding gives the home view, and the site's namesCutByEdges and, with the
 * phone rules, stateNamesCutByEdges name what they leave out. Their measure sums each
 * character's advance in Geist Map Medium, as the site's textMeasure sums the canvas's
 * advances in Geist 500 (RD-M7). The site leaves a city name out by its name, so every city of
 * that name is left out; the table holds the ids of all of them.
 */
function homeCut(site, geo, windows) {
  const homeNames = site['map/basemap/home-names.ts'];
  const limits = site['map/basemap/limits.ts'];
  const font = readJson(FONT_ADVANCES);
  const advance = new Map(font.advances);
  const measure = (text, size) => {
    let width = 0;
    for (const character of text) {
      const units = advance.get(character.codePointAt(0));
      if (units === undefined) throw new Stop(EXIT_DIFFERS, `the home cut measures '${text}', and '${character}' has no advance in ${repoPath(FONT_ADVANCES)}`);
      width += (units * size) / font.unitsPerEm;
    }
    return width;
  };
  const cities = homeNames.cityNamesOf(geo.usNames);
  const cityIds = new Map();
  for (const feature of geo.files['us-names.json'].features) {
    const ids = cityIds.get(feature.properties.name) ?? [];
    ids.push(feature.id);
    cityIds.set(feature.properties.name, ids);
  }
  const stateIds = new Map(geo.named.map((state, index) => [state.name, [index]]));
  const rows = [];
  const lines = [];
  for (const window of windows) {
    const size = { width: window.width, height: window.height };
    const insets = { top: window.top, right: window.trailing, bottom: window.bottom, left: window.leading };
    if (size.width - insets.left - insets.right <= 0 || size.height - insets.top - insets.bottom <= 0) {
      throw new Stop(EXIT_DIFFERS, `map window ${window.name} has no area between its insets`);
    }
    const home = limits.viewLimits(size, insets).home;
    const cutCities = homeNames.namesCutByEdges(cities, home, size, measure);
    const cutStates = homeNames.stateNamesCutByEdges(geo.named, home, size, measure);
    const idsOf = (names, table, kind) => [...new Set(names)].flatMap((name) => {
      const ids = table.get(name);
      if (ids === undefined) throw new Stop(EXIT_DIFFERS, `the home cut of ${window.name} names the ${kind} '${name}', which has no id`);
      return ids;
    }).sort((a, b) => a - b);
    const row = { name: window.name, cities: idsOf(cutCities, cityIds, 'city'), states: idsOf(cutStates, stateIds, 'state') };
    rows.push(row);
    lines.push(`home cut ${window.name}: home zoom ${Math.round(home.zoom * 1e7) / 1e7}; cities cut ${cutCities.length} [${row.cities.join(', ')}]; states cut ${cutStates.length} [${row.states.join(', ')}]`);
  }
  return { rows, lines, measured: `${font.font}, ${font.advances.length} advances, unitsPerEm ${font.unitsPerEm}` };
}

// The style spec's support table ---------------------------------------------------------

/** The style spec's version, tarball and integrity, as the site's lock names them. */
function lockedStyleSpec() {
  const entry = readJson(LOCK).packages?.[`node_modules/${STYLE_SPEC_PACKAGE}`];
  if (entry === undefined || typeof entry.resolved !== 'string' || typeof entry.integrity !== 'string') {
    throw new Stop(EXIT_CANNOT_LOAD, `${repoPath(LOCK)} names no ${STYLE_SPEC_PACKAGE} with a tarball and an integrity`);
  }
  return entry;
}

/** The map engine's version, from the kit's pinned package line. */
function pinnedEngine() {
  const found = /\.package\(url: "https:\/\/github\.com\/maplibre\/maplibre-gl-native-distribution", exact: "(\d+)\.(\d+)\.(\d+)"\)/.exec(readFileSync(KIT_MANIFEST, 'utf8'));
  if (found === null) throw new Stop(EXIT_CANNOT_LOAD, `${repoPath(KIT_MANIFEST)} pins no map engine`);
  return found.slice(1).map(Number);
}

/** One file out of a .tar.gz, by its path. */
function fromTarball(gzipped, wanted) {
  const tar = gunzipSync(gzipped);
  let longName = null;
  for (let at = 0; at + 512 <= tar.length; ) {
    const header = tar.subarray(at, at + 512);
    if (header.every((byte) => byte === 0)) break;
    const field = (from, length) => header.subarray(from, from + length).toString('utf8').replace(/\0.*$/s, '');
    const size = Number.parseInt(field(124, 12).trim() || '0', 8);
    const type = field(156, 1);
    const prefix = field(345, 155);
    const name = longName ?? (prefix === '' ? field(0, 100) : `${prefix}/${field(0, 100)}`);
    const body = tar.subarray(at + 512, at + 512 + size);
    longName = null;
    if (type === 'x') {
      const path = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString('utf8'));
      if (path !== null) longName = path[1];
    } else if ((type === '0' || type === '') && name === wanted) {
      return body;
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  throw new Stop(EXIT_CANNOT_LOAD, `the tarball holds no ${wanted}`);
}

/** The support table: the given tarball, or one fetched from the npm registry; either checked. */
function supportTable(given) {
  const locked = lockedStyleSpec();
  let bytes;
  let scratch = null;
  if (given !== null) {
    bytes = readFileSync(given);
  } else {
    scratch = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'style-spec-'));
    const file = join(scratch, 'style-spec.tgz');
    try {
      execFileSync('curl', ['-sSfL', '--retry', '3', '-o', file, locked.resolved], { stdio: ['ignore', 'inherit', 'inherit'] });
    } catch {
      rmSync(scratch, { recursive: true, force: true });
      throw new Stop(EXIT_CANNOT_LOAD, `could not fetch ${locked.resolved}`);
    }
    bytes = readFileSync(file);
    rmSync(scratch, { recursive: true, force: true });
  }
  const [algorithm, expected] = locked.integrity.split('-', 2);
  const actual = createHash(algorithm).update(bytes).digest('base64');
  if (actual !== expected) {
    throw new Stop(EXIT_CANNOT_LOAD, `the ${STYLE_SPEC_PACKAGE} tarball's ${algorithm} is ${actual}, not the lock's ${expected}`);
  }
  return { table: JSON.parse(fromTarball(bytes, STYLE_SPEC_TABLE).toString('utf8')), version: locked.version, resolved: locked.resolved };
}

// The check against the engine -----------------------------------------------------------

/** A property's types that hold an array as a plain value, not an expression. */
const ARRAY_TYPES = new Set(['array', 'padding', 'variableAnchorOffsetCollection', 'numberArray', 'colorArray']);
/** Expression operators that read the feature, so a property using one is data-driven. */
const FEATURE_OPERATORS = new Set(['get', 'has', 'id', 'properties', 'geometry-type', 'feature-state', 'within', 'distance', 'accumulated']);

/** A piece's iOS entry, or undefined when the table has none. */
function iosEntry(table, key) {
  const support = (entry, kind = 'basic functionality') => entry?.['sdk-support']?.[kind]?.ios;
  const dataDriven = key.endsWith(' (data-driven)');
  const bare = dataDriven ? key.slice(0, -' (data-driven)'.length) : key;
  const [kind, name] = bare.includes(':') ? [bare.slice(0, bare.indexOf(':')), bare.slice(bare.indexOf(':') + 1)] : [bare, ''];
  if (kind === 'root') return support(table.$root?.[name]);
  if (kind === 'filter') return support(table.layer?.filter);
  if (kind === 'layer-type') return support(table.layer?.type?.values?.[name]);
  if (kind === 'expr') return support(table.expression_name?.values?.[name]);
  if (/^(source_|layout_|paint_)/.test(kind)) {
    if (kind.startsWith('source_') && name === '*') return undefined;
    return support(table[kind]?.[name], dataDriven ? 'data-driven styling' : 'basic functionality');
  }
  return undefined;
}

function versionAtMost(value, pin) {
  if (typeof value !== 'string') return false;
  const found = /^(\d+)\.(\d+)\.(\d+)$/.exec(value.trim());
  if (found === null) return false;
  const version = found.slice(1).map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (version[i] < pin[i]) return true;
    if (version[i] > pin[i]) return false;
  }
  return true;
}

/**
 * Every piece of the styles, each with its outcome, and the problems no table entry covers:
 * an array that is not an expression where one must be, and an interpolation type that is
 * neither read nor named.
 */
function supportCheck(styles, table, corrections, pin) {
  const operators = table.expression_name.values;
  const interpolations = new Set(corrections.interpolations);
  const pieces = new Map();
  const problems = [];
  const counts = new Map();
  const note = (key, where) => {
    if (!pieces.has(key)) pieces.set(key, { places: new Set() });
    pieces.get(key).places.add(where);
  };
  const isExpression = (value) => Array.isArray(value) && value.length > 0 && typeof value[0] === 'string' && operators[value[0]] !== undefined;
  const readsFeature = (value) => {
    if (!Array.isArray(value)) return value !== null && typeof value === 'object' ? Object.values(value).some(readsFeature) : false;
    if (typeof value[0] === 'string' && FEATURE_OPERATORS.has(value[0])) return true;
    if (value[0] === 'literal' || value[0] === 'within' || value[0] === 'distance') return false;
    return value.some(readsFeature);
  };
  const walk = (value, where, styleName) => {
    if (Array.isArray(value)) {
      if (value.length > 0 && typeof value[0] === 'string') {
        const op = value[0];
        if (operators[op] === undefined) {
          problems.push(`${where}: ["${op}", ...] is not an operator in the table, and an array whose first element is a string must be one (or sit inside a literal, or be a match label list)`);
          return;
        }
        note(`expr:${op}`, where);
        if (op === 'literal' || op === 'within' || op === 'distance') return;
        if (op.startsWith('interpolate')) {
          const type = value[1];
          const name = Array.isArray(type) && typeof type[0] === 'string' ? type[0] : JSON.stringify(type);
          if (interpolations.has(name)) {
            const key = `${styleName} ${name}`;
            counts.set(key, (counts.get(key) ?? 0) + 1);
          } else {
            problems.push(`${where}: the interpolation type '${name}' is neither ${corrections.interpolations.join(' nor ')} nor a named piece`);
          }
          for (const item of value.slice(2)) walk(item, where, styleName);
          return;
        }
        if (op === 'match') {
          walk(value[1], where, styleName);
          for (let i = 2; i < value.length - 1; i += 2) {
            if (!Array.isArray(value[i])) walk(value[i], where, styleName);
            walk(value[i + 1], where, styleName);
          }
          walk(value[value.length - 1], where, styleName);
          return;
        }
        for (const item of value.slice(1)) walk(item, where, styleName);
        return;
      }
      for (const item of value) walk(item, where, styleName);
      return;
    }
    if (value !== null && typeof value === 'object') for (const item of Object.values(value)) walk(item, where, styleName);
  };
  for (const [styleName, style] of styles) {
    for (const key of Object.keys(style)) note(`root:${key}`, `${styleName} (root)`);
    for (const [id, source] of Object.entries(style.sources)) {
      for (const key of Object.keys(source)) note(`source_${source.type}:${key}`, `${styleName} source ${id}`);
    }
    for (const layer of style.layers) {
      const where = `${styleName} ${layer.id}`;
      note(`layer-type:${layer.type}`, where);
      if (layer.filter !== undefined) {
        note('filter', where);
        if (isExpression(layer.filter)) walk(layer.filter, `${where} filter`, styleName);
        else problems.push(`${where}: its filter is not an expression`);
      }
      for (const group of ['layout', 'paint']) {
        for (const [key, value] of Object.entries(layer[group] ?? {})) {
          const piece = `${group}_${layer.type}:${key}`;
          note(piece, where);
          if (isExpression(value)) {
            walk(value, `${where} ${key}`, styleName);
            if (readsFeature(value)) note(`${piece} (data-driven)`, where);
          } else if (Array.isArray(value) && !ARRAY_TYPES.has(table[`${group}_${layer.type}`]?.[key]?.type)) {
            problems.push(`${where} ${key}: an array that is not an expression, for a property that takes no array`);
          }
        }
      }
    }
  }
  for (const key of corrections.runtime) note(key, 'run time (the kit)');
  const unlistedNamed = new Map(corrections.unlisted.map((entry) => [entry.piece, entry]));
  const rows = [...pieces.entries()].map(([key, { places }]) => {
    const ios = iosEntry(table, key);
    let outcome;
    if (ios === undefined) outcome = unlistedNamed.has(key) ? 'unlisted, named' : 'UNLISTED';
    else outcome = versionAtMost(ios, pin) ? 'read' : 'MARKED OTHERWISE';
    return { key, ios: ios === undefined ? '(none)' : String(ios), outcome, places: [...places] };
  });
  rows.sort((a, b) => a.outcome.localeCompare(b.outcome) || a.key.localeCompare(b.key));
  for (const row of rows) {
    if (row.outcome === 'UNLISTED') problems.push(`${row.key}: the table has no iOS entry for it, and style-native.json does not name it`);
    if (row.outcome === 'MARKED OTHERWISE') problems.push(`${row.key}: its iOS entry is ${row.ios}, not a version at or below ${pin.join('.')}`);
  }
  const runtimeRead = corrections.runtime.filter((key) => {
    const ios = iosEntry(table, key);
    return ios !== undefined && versionAtMost(ios, pin);
  });
  for (const key of corrections.runtime) if (!runtimeRead.includes(key)) problems.push(`run-time piece ${key}: the table does not read it on iOS ${pin.join('.')}`);
  const notes = corrections.unlisted.filter((entry) => !pieces.has(entry.piece)).map((entry) => `note: style-native.json names ${entry.piece}, which the styles no longer use`);
  return { rows, problems, counts, notes };
}

/**
 * Every snowlight-resource:/ URL in the styles names a file under Map/ (MapResources.swift
 * makes the placeholder the kit bundle's resource folder, where .copy("Map/Styles") and
 * .copy("Map/Fonts") keep each folder by name): a URL naming no file would leave a source
 * that never loads, and a map that never goes idle.
 */
function resourceCheck(styles) {
  const problems = [];
  const named = new Set();
  for (const [styleName, style] of styles) {
    const text = JSON.stringify(style);
    for (const found of text.matchAll(/snowlight-resource:\/([^"]*)/g)) {
      const rest = found[1];
      const path = join(MAP, ...rest.split('/'));
      named.add(rest);
      let isFile = false;
      try {
        isFile = rest !== '' && !rest.split('/').includes('..') && statSync(path).isFile();
      } catch {
        // Not there: judged below.
      }
      if (!isFile) problems.push(`${styleName}: ${RESOURCE}${rest} names no committed file (${repoPath(path)})`);
      else if (rest.startsWith('Fonts/') && !Object.values(FONT_FILES).includes(rest.slice('Fonts/'.length))) {
        problems.push(`${styleName}: ${RESOURCE}${rest} names a file under Map/Fonts/ that is not one of the bundled fonts (${Object.values(FONT_FILES).join(', ')})`);
      }
    }
  }
  return { problems, named: [...named].sort() };
}

/** Every layer each replacement row names is in the site's style: a row may not go stale. */
function rowsName(siteStyles, corrections) {
  const problems = [];
  const layers = new Set(siteStyles.flatMap((style) => style.layers.map((layer) => layer.id)));
  for (const row of corrections.replacements) {
    for (const id of row.layers ?? []) {
      if (!layers.has(id)) problems.push(`replacement row ${row.row} names the layer '${id}', which the site's style no longer has`);
    }
  }
  return problems;
}

/** The seven samples the check must refuse, each beside a base it passes. */
function selfTest(table, corrections, pin, siteStyles) {
  const base = {
    version: 8,
    name: 'sample',
    sources: {},
    layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#000000' } }],
  };
  const passes = (styles, fixes = corrections) => supportCheck(styles, table, fixes, pin).problems.length === 0 && rowsName(siteStyles, fixes).length === 0 && resourceCheck(styles).problems.length === 0;
  const withLayer = (layer, file = 'us-lines.json') => {
    const style = copyOf(base);
    style.sources.lines = { type: 'geojson', data: STYLE_URL(file) };
    style.layers.push(layer);
    return style;
  };
  const failures = [];
  if (!passes([['sample', base]]) || !passes([['sample', withLayer({ id: 'lines', type: 'line', source: 'lines' })]])) failures.push('the base sample itself does not pass');
  const samples = [
    ['a property the table marks unsupported (a data-driven line-cap)', [['sample', withLayer({ id: 'lines', type: 'line', source: 'lines', layout: { 'line-cap': ['get', 'cap'] } })]], corrections],
    ['an unlisted key not on the list (the root key transition, taken off the list)', [['sample', { ...base, transition: { duration: 0, delay: 0 } }]], { ...corrections, unlisted: corrections.unlisted.filter((entry) => entry.piece !== 'root:transition') }],
    ['an operator missing from the table', [['sample', withLayer({ id: 'lines', type: 'line', source: 'lines', paint: { 'line-width': ['sum-of', 1, 2] } })]], corrections],
    ['a replacement row naming a layer the style no longer has', [['sample', base]], { ...corrections, replacements: [...corrections.replacements, { row: 'sample', layers: ['us-label-gone'] }] }],
    ['a run-time piece the table does not read (feature-state)', [['sample', base]], { ...corrections, runtime: ['expr:feature-state'] }],
    ['an interpolation type neither linear, exponential nor a named piece', [['sample', withLayer({ id: 'lines', type: 'line', source: 'lines', paint: { 'line-width': ['interpolate', ['cubic-bezier', 0, 0, 1, 1], ['zoom'], 3, 1, 6, 2] } })]], corrections],
    ['a snowlight-resource:/ URL that names no committed file', [['sample', withLayer({ id: 'lines', type: 'line', source: 'lines' }, 'us-lines-gone.json')]], corrections],
  ];
  let refused = 0;
  for (const [name, styles, fixes] of samples) {
    if (passes(styles, fixes)) failures.push(`the sample '${name}' was not refused`);
    else refused += 1;
  }
  return { failures, refused, count: samples.length };
}

// Making the files -----------------------------------------------------------------------

function fileText(value) {
  return `${JSON.stringify(value)}\n`;
}

async function makeAll(specTarball) {
  const { site, STAND_IN } = await loadSite();
  const corrections = readJson(CORRECTIONS);
  const style = site['map/basemap/style.ts'];
  const themes = site['theme/themes.ts'];
  const css = site['theme/css.ts'];
  const ids = site['map/basemap/ids.ts'];

  const look = siteLookLines();
  const lookSha = sha256(look.text);
  const watched = corrections.watched.find((entry) => entry.path === LOOK_FILE && entry.function === 'look');
  say(`look(): ${LOOK_FILE}:${look.from}-${look.to}, sha256 ${lookSha}`);
  const problems = [];
  if (watched === undefined || watched.sha256 !== lookSha) {
    problems.push(`the site's look() (${LOOK_FILE}:${look.from}-${look.to}) is not the one restated here (style-native.json holds ${watched?.sha256 ?? 'no sha256'}): restate it in export-style.mjs and put its new sha256 in style-native.json`);
  }

  const geo = geographyFiles(site);
  const files = {};
  for (const [name, value] of Object.entries(geo.files)) files[name] = value;

  const page = pageHairline();
  say(page.line);

  const siteStyles = [];
  const styles = [];
  for (const appearance of APPEARANCES) {
    const theme = themes.themeOf(appearance.theme);
    const token = tokenReader(phoneProperties(theme, css, page.value));
    const built = style.buildBasemapStyle({
      usLines: geo.usLinesData,
      schools: `${STAND_IN}schools.pmtiles`,
      ...restatedLook(token, style.paletteTokens),
    });
    siteStyles.push(copyOf(built));
    const native = copyOf(built);
    for (const name of APPLIED) {
      const row = corrections.replacements.find((one) => one.row === name);
      if (row === undefined) throw new Stop(EXIT_DIFFERS, `style-native.json has no replacement row ${name}`);
      REPLACE[name](native, row, site, geo, appearance.file === 'dark.json' ? 'dark' : 'light', token);
    }
    const text = JSON.stringify(native);
    if (text.includes(STAND_IN)) problems.push(`${appearance.file}: a stand-in of style-hooks.mjs reached the style`);
    // The engine splits a color function's parts on commas alone, and drops a layer whose color
    // it cannot read (row 16).
    for (const color of text.matchAll(/"((?:rgb|hsl)a?\([^"]*\))"/g)) {
      if (!/^(?:rgb|hsl)a?\([0-9.%]+(?:,[0-9.%]+){2,3}\)$/.test(color[1])) problems.push(`${appearance.file}: the engine does not read the color ${color[1]} (row 16)`);
    }
    // The one text Map/MapStyles.swift puts the street tiles' real address in place of.
    if (text.split(STREET_TILES).length !== 2) problems.push(`${appearance.file}: ${STREET_TILES} is not there once`);
    if (text.includes('"feature-state"')) problems.push(`${appearance.file}: feature state is left (row 1)`);
    for (const scheme of ['asset://', `${site['map/basemap/openfreemap.ts'].OPENFREEMAP_PROTOCOL}://`, `${ids.SCHOOL_TILES_PROTOCOL}://`]) {
      if (text.includes(scheme)) problems.push(`${appearance.file}: the site's ${scheme} is left`);
    }
    for (const key of ['glyphs', 'sprite']) if (key in native) problems.push(`${appearance.file}: the style has a ${key} key`);
    for (const [id, source] of Object.entries(native.sources)) if ('filter' in source) problems.push(`${appearance.file}: the source ${id} keeps a filter (row 14)`);
    say(`${appearance.file}: the site's ${theme.id} theme (${theme.scheme}), phone rules; ${native.layers.length} layers; sources ${Object.keys(native.sources).join(', ')}`);
    for (const [family, faces] of Object.entries(native['font-faces'])) {
      say(`  font-faces: ${family} -> ${faces.map((face) => `${face.url} (${face['unicode-range'].length} ranges)`).join(', ')}`);
    }
    styles.push([appearance.file, native]);
    files[appearance.file] = native;
  }

  const names = checkNames(geo);
  problems.push(...names.problems);
  say(`names: ${names.count} features (${geo.files['us-names.json'].features.length} cities, ${geo.files['us-state-names.json'].features.length} state names), the site's own names file less the fields the export adds; the state table is the site's namedStates`);

  const pin = pinnedEngine();
  const { table, version } = supportTable(specTarball);
  say(`the support table: ${STYLE_SPEC_PACKAGE} ${version} (the lock's integrity checked), against MapLibre Native iOS ${pin.join('.')} (ios/SnowlightKit/Package.swift)`);
  const support = supportCheck(styles, table, corrections, pin);
  problems.push(...support.problems, ...rowsName(siteStyles, corrections));
  say('the support report (outcome, piece, iOS entry, where):');
  for (const row of support.rows) {
    const places = row.places.slice(0, 3).join(', ') + (row.places.length > 3 ? ` (+${row.places.length - 3})` : '');
    say(`  ${row.outcome.padEnd(16)} ${row.key}  ios ${row.ios}  ${places}`);
  }
  for (const line of support.notes) say(line);
  const tally = (outcome) => support.rows.filter((row) => row.outcome === outcome).length;
  say(`support: ${support.rows.length} distinct pieces; ${tally('read')} read; ${tally('MARKED OTHERWISE')} marked otherwise; ${tally('unlisted, named') + tally('UNLISTED')} unlisted (${tally('unlisted, named')} named in style-native.json); run-time pieces ${corrections.runtime.length}`);
  for (const [key, count] of [...support.counts.entries()].sort()) say(`  interpolation ${key}: ${count}, read under interpolate`);
  const test = selfTest(table, corrections, pin, siteStyles);
  problems.push(...test.failures.map((failure) => `self-test: ${failure}`));
  say(`self-test: ${test.refused} of ${test.count} samples refused${test.failures.length === 0 ? ', and the base sample passes' : ''}`);

  const windows = readJson(WINDOWS);
  for (const window of windows) {
    say(`map window ${window.name}: ${window.width} x ${window.height} pt; insets top ${window.top} leading ${window.leading} bottom ${window.bottom} trailing ${window.trailing}`);
  }
  const cut = homeCut(site, geo, windows);
  say(`the home cut, measured with ${repoPath(FONT_ADVANCES)} (${cut.measured}):`);
  for (const line of cut.lines) say(`  ${line}`);
  files['home-cut.json'] = cut.rows;
  return { files, problems, resources: resourceCheck(styles) };
}

async function main(argv) {
  if (!nodeIsNewEnough()) throw new Stop(EXIT_USAGE, `this needs Node 22.18 or newer to load the site's TypeScript; this is ${process.versions.node}`);
  const usage = 'usage: node ios/tools/export-style.mjs [--check] [--spec <style spec tarball>]';
  let checking = false;
  let spec = null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--check') checking = true;
    else if (argv[i] === '--spec' && i + 1 < argv.length) spec = argv[(i += 1)];
    else throw new Stop(EXIT_USAGE, usage);
  }
  const started = Date.now();
  const { files, problems, resources } = await makeAll(spec);
  if (checking) {
    const empty = join(STYLES, NO_SCHOOLS);
    if (!existsSync(empty) || !readFileSync(empty).equals(readFileSync(TOUR_NO_SCHOOLS))) problems.push(`${repoPath(empty)} is not the tour's archive of no school (${repoPath(TOUR_NO_SCHOOLS)})`);
    problems.push(...resources.problems);
    if (resources.problems.length === 0) say(`resources: every ${RESOURCE} URL in both styles names a committed file under Map/: ${resources.named.join(', ')}`);
  }
  if (problems.length > 0) {
    for (const problem of problems) say(`FAILED: ${problem}`);
    throw new Stop(EXIT_DIFFERS, `${problems.length} ${problems.length === 1 ? 'problem' : 'problems'} above`);
  }
  if (checking) {
    const differ = [];
    for (const [name, value] of Object.entries(files)) {
      const path = join(STYLES, name);
      const text = fileText(value);
      if (!existsSync(path) || readFileSync(path, 'utf8') !== text) differ.push(repoPath(path));
      else say(`same: ${repoPath(path)} (${Buffer.byteLength(text)} bytes)`);
    }
    if (differ.length > 0) {
      for (const path of differ) say(`differs: ${path} is not what the site's style and geography make now`);
      throw new Stop(EXIT_DIFFERS, "the map's style files differ from the site's. Make them again (node ios/tools/export-style.mjs)");
    }
    say(`export-style: ${Object.keys(files).length} files match the site's style and geography (zone ${process.env.TZ}, ${Date.now() - started} ms)`);
    return;
  }
  mkdirSync(STYLES, { recursive: true });
  for (const [name, value] of Object.entries(files)) {
    const text = fileText(value);
    writeFileSync(join(STYLES, name), text);
    say(`wrote ${repoPath(join(STYLES, name))} (${Buffer.byteLength(text)} bytes)`);
  }
  say(`export-style: wrote ${Object.keys(files).length} files (zone ${process.env.TZ}, ${Date.now() - started} ms)`);
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  if (error instanceof Stop) {
    say(`export-style: ${error.message}`);
    process.exitCode = error.code;
  } else {
    say(`export-style: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    process.exitCode = EXIT_CANNOT_LOAD;
  }
}

#!/usr/bin/env node
// export-glow.mjs: the numbers of the site's own light (web/src/map/glow), for the app's.
//
//   node ios/tools/export-glow.mjs           writes the two files below
//   node ios/tools/export-glow.mjs --check   fails when they are not what the site's code makes now
//
// The site draws its lit schools as light: each school's is added up with the others' in a picture of its own, spread and
// toned down, and laid over the map (web/src/map/glow/GlowLayer.ts). The app does the same with Metal, inside its map engine
// (Map/GlowPainter.swift). No number of that is typed by hand in the app:
//
//   State/GlowNumbers.swift   what each size and strength is by zoom, the bloom's scales and weights, the floor, the steps and
//                             tones by day, both looks' colors and the state lines' gray: read by State/GlowCurves.swift
//   Map/Glow/numbers.msl      what the shaders use beside what each frame hands them: read by Map/Glow/glow.msl
//
// The sums made of them (web/src/map/glow/curves.ts) are written again in Swift and held to the site's answers by the golden
// family map-glow (gen-golden.mjs). The shaders themselves are written again too, and no script can say that two shaders draw
// the same: so the sha256 of what they were written from is held here (WATCHED), and a change of the site's fails the check
// until someone has looked at it. The structs that the core hands the shaders are held to theirs, field by field.
//
// It asks the site's modules as export-style.mjs does, and reads the few constants they do not export from their text. A change
// of a name or a form on the site stops it with a line that says what is missing.
//
// Exit: 0 same, or written; 1 differs; 2 the site's code does not load; 3 wrong use; 4 something outside web/src was loaded.
//
// Node's built-in modules only.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { register } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const EXIT_DIFFERS = 1;
const EXIT_CANNOT_LOAD = 2;
const EXIT_USAGE = 3;
const EXIT_OUTSIDE_WATCH = 4;

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = realpathSync(join(HERE, '..', '..'));
const SITE = join(REPO, 'web', 'src');
const NUMBERS_SWIFT = 'ios/SnowlightCore/Sources/SnowlightCore/State/GlowNumbers.swift';
const NUMBERS_MSL = 'ios/SnowlightKit/Sources/SnowlightKit/Map/Glow/numbers.msl';
const STYLES = 'ios/SnowlightKit/Sources/SnowlightKit/Map/Styles/';
/** The shaders' structs, and the core's that are handed to them byte for byte. */
const SHADERS_MSL = 'ios/SnowlightKit/Sources/SnowlightKit/Map/Glow/glow.msl';
const FRAME_SWIFT = 'ios/SnowlightCore/Sources/SnowlightCore/State/GlowFrame.swift';

const CURVES = 'map/glow/curves.ts';
const SHADERS = 'map/glow/shaders.ts';
const TONEMAP = 'map/glow/tonemap.ts';
const COLOR = 'map/glow/color.ts';
const DOTS = 'map/basemap/dots.ts';
const THEMES = 'theme/themes.ts';
const LAYER = 'map/glow/GlowLayer.ts';

/**
 * What Map/Glow/glow.msl, Map/GlowPainter.swift and State/GlowFrame.swift were written from: [the file, from this line of it, to
 * the line before that one, sha256]. A whole file where no lines are named. When one differs: look at what changed on the site,
 * change the app's with it, look at both pictures side by side, and put the new sha256 here.
 */
const WATCHED = [
  [LAYER, '  prerender(gl: WebGL2RenderingContext, args: CustomRenderMethodInput): void {', '  private finishFrame(started: number, res: GpuResources | null): void {', '401fceec2dcf01b34a5d70620371874a7fd4a5ba0586d1420b749037984f0f4e'],
  ['map/glow-mount.ts', 'export function glowLook(token: (name: string) => string = pageToken): GlowLook {', ' * The dots\' white: the page\'s --text-1 (src/styles/global.css), which the', '8da82f46d87c3ba46027dde444e6b364b408d3d0108f5e0b264e7012625d7fb9'],
  [SHADERS, null, null, 'd240c3eb28f8bd970321f924056fcbfbe43e60665af30d466ab5c169643f0dd5'],
  [TONEMAP, null, null, '762b43d733574e4f2c241c82f94f1a607cd807e6f84899524ef5a0827b2de32c'],
  [LAYER, '  private beginFrame(gl: WebGL2RenderingContext, res: GpuResources): FrameState {', '  private copyUnder(gl: WebGL2RenderingContext, res: GpuResources): WebGLTexture | null {', '5f2d21a233701edae88205ca9208d02b16774801540d7fd84a6b0e53302e5613'],
  [LAYER, '  private drawComposite(', '  private drawDust(gl: WebGL2RenderingContext, args: CustomRenderMethodInput): boolean {', '71ff4ef6ad1504123cebf26477188f53254f6ebb841bd0b7d6a9e832d400cfe1'],
  // The lines a shader or a draw call takes from elsewhere: the shaders' own sums in curves.ts, the light's strength before it is toned
  // down, what a look's colors become, where the blend's blur runs, and what the light's pictures hold and how they are read.
  [CURVES, 'export const BLEND_FLOOR_GLSL = /* glsl */ `', "/** {@link blendFloor}'s gain that shows a knee's light as `peak`, less 2% of the knee, and none at no lift. */", 'a0a6460728ad37a12787c97b0c58cc6634530c6d4556009fe14ec736b4ca4297'],
  [CURVES, 'export const BLOOM_SOURCE_GLSL = /* glsl */ `', '// --- 8-bit fallback ------------------------------------------------------------', 'd248d800f933325897f7f9c29d9b1264251dd64822dfe1492b066b5a18532883'],
  [LAYER, '/** Accumulated light multiplier ahead of the tone map. */', 'interface GpuResources {', 'c6e405d51a31d42b12b44df83bb1fe745b4fbd843281667f864b8028765e1423'],
  [LAYER, 'function blurRegions(', 'export class GlowLayer implements CustomLayerInterface {', 'f46cae84dcff1b29fb0814875d9b8b9c3afa85bcb94dc43eba1798a0e50ada54'],
  [LAYER, '  setLook(look: GlowLook): void {', '  /** Whether lit schools are drawn as flat glyphs at every zoom (no light). */', 'c27c334365ff936083c28171c42891f64a99d5e2ad1862679fc6d81cce933230'],
  ['map/glow/region.ts', null, null, '3027afeb6b30a81f22700d79a74c2e4c733159a54e10e102308822d4a94e76ef'],
  ['map/glow/gl.ts', 'function createColorTexture(', 'export function deleteLightTarget(gl: WebGL2RenderingContext, target: LightTarget): void {', '86ab214ef100be8923d4d07adc68c6c99946153e2dd287f84b04e1371cc70956'],
];

/** The app's two looks and the site's themes they are (export-style.mjs, APPEARANCES). */
const LOOKS = [
  { name: 'dark', theme: 'midnight', style: 'dark.json' },
  { name: 'light', theme: 'daylight', style: 'light.json' },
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

function siteText(name) {
  return readFileSync(join(SITE, ...name.split('/')), 'utf8');
}

function repoPath(absolute) {
  return relative(REPO, absolute).split(sep).join('/');
}

/** The site's modules asked for their numbers; nothing from outside web/src. */
async function loadSite() {
  const { reported } = await import('./node-register.mjs');
  // Registered after node-register.mjs, so Node asks these hooks first.
  register('./style-hooks.mjs', import.meta.url);
  const site = {};
  for (const name of [CURVES, SHADERS, TONEMAP, COLOR, DOTS, THEMES]) {
    try {
      site[name] = await import(pathToFileURL(join(SITE, ...name.split('/'))).href);
    } catch (error) {
      throw new Stop(EXIT_CANNOT_LOAD, `web/src/${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const outside = new Set();
  for (const message of reported()) {
    for (const path of message.kind === 'load' ? [message.path] : [message.from, message.to]) {
      const real = existsSync(path) ? realpathSync(path) : path;
      if (!repoPath(real).startsWith('web/src/')) outside.add(repoPath(real));
    }
  }
  if (outside.size > 0) throw new Stop(EXIT_OUTSIDE_WATCH, `loaded from outside web/src: ${[...outside].sort().join(', ')}`);
  return site;
}

/** A value a module exports. */
function told(site, file, name) {
  const value = site[file][name];
  if (value === undefined) throw new Stop(EXIT_DIFFERS, `web/src/${file} exports no '${name}' any more`);
  return value;
}

/** A number the site keeps to itself: `const NAME = 1.5;`, at the start of a line of its text. */
function kept(file, name) {
  const found = [...siteText(file).matchAll(new RegExp(`^(?:export )?const ${name} = ([0-9][0-9_.e+-]*)( \\* ([0-9][0-9_.]*))?;$`, 'gm'))];
  if (found.length !== 1) throw new Stop(EXIT_DIFFERS, `web/src/${file} has no one line 'const ${name} = <number>;'`);
  const number = (text) => Number(text.replace(/_/g, ''));
  return number(found[0][1]) * (found[0][3] === undefined ? 1 : number(found[0][3]));
}

/** Fails where the site's lines the app's shaders and draw calls were written from are others now. */
function heldToWatched() {
  const problems = [];
  for (const [file, from, to, sha] of WATCHED) {
    let text = siteText(file);
    if (from !== null) {
      const start = text.indexOf(`${from}\n`);
      const end = text.indexOf(`${to}\n`, start + 1);
      if (start < 0 || end < 0) throw new Stop(EXIT_DIFFERS, `web/src/${file} has no lines from '${from.trim()}' to '${to.trim()}'`);
      text = text.slice(start, end);
    }
    const now = createHash('sha256').update(text).digest('hex');
    if (now !== sha) {
      problems.push(`web/src/${file}${from === null ? '' : ` from '${from.trim()}'`} is not what the app's light was written from (sha256 ${now}, not ${sha}): look at the change, change Map/Glow/glow.msl, Map/GlowPainter.swift or State/GlowFrame.swift with it, and put the new sha256 in WATCHED (ios/tools/export-glow.mjs)`);
    }
  }
  return problems;
}

/**
 * The night's two big functions have a caller beside the night's own, or the graphics' compiler builds them into it and a number of the
 * black map here and there is another (`glow_never_fragment` says more).
 */
function nightProblems() {
  const text = readFileSync(join(REPO, SHADERS_MSL), 'utf8');
  return ['shown_light', 'toned'].flatMap((name) => {
    const calls = [...text.matchAll(new RegExp(`(?<!^static float[34] )\\b${name}\\(`, 'gm'))].length;
    return calls >= 2 ? [] : [`${SHADERS_MSL} calls ${name} in ${calls} ${calls === 1 ? 'place' : 'places'}: the black map stays to the last bit only while two shaders do`];
  });
}

/**
 * What the shaders read and what the core hands them: each struct of glow.msl that is written `struct Glow...` and the public
 * one of the same name in GlowFrame.swift, the same fields in the same order, each four numbers.
 */
function structProblems() {
  const bodies = (path, form, field) => {
    const found = new Map();
    for (const [, name, body] of readFileSync(join(REPO, path), 'utf8').matchAll(form)) {
      const lines = body.split('\n').map((line) => line.trim()).filter((line) => line !== '');
      found.set(name, lines.map((line) => field.exec(line)?.[1] ?? `'${line}', which is not four numbers`));
    }
    return found;
  };
  const shaders = bodies(SHADERS_MSL, /^struct (Glow[A-Za-z]+) \{\n([^}]*)\};/gm, /^float4 ([a-z0-9]+);$/);
  const core = bodies(FRAME_SWIFT, /^public struct (Glow[A-Za-z]+): Equatable, Sendable \{\n((?: {4}let [a-z0-9]+: SIMD4<Float>\n)+)\}/gm, /^let ([a-z0-9]+): SIMD4<Float>$/);
  if (shaders.size === 0) throw new Stop(EXIT_DIFFERS, `${SHADERS_MSL} has no struct to compare`);
  const problems = [];
  for (const name of new Set([...shaders.keys(), ...core.keys()])) {
    const [one, other] = [shaders.get(name)?.join(', ') ?? 'none', core.get(name)?.join(', ') ?? 'none'];
    if (one !== other) problems.push(`struct ${name} is (${one}) in ${SHADERS_MSL} and (${other}) in ${FRAME_SWIFT}`);
  }
  return problems;
}

// The numbers ----------------------------------------------------------------------------

const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

function channels(hex, where) {
  const found = HEX.exec(hex);
  if (found === null) throw new Stop(EXIT_DIFFERS, `${where} is '${hex}', not a #rrggbb color`);
  return found.slice(1).map((pair) => Number.parseInt(pair, 16));
}

/** What the site's glow draws with in a theme (glow-mount.ts glowLook, theme/themes.ts), and the gray of the app's state lines. */
function lookOf(site, { theme: id, style }) {
  const theme = told(site, THEMES, 'themeOf')(id);
  const { tokens, glow } = theme;
  const beyond = glow.mode === 'flat' ? [tokens.bg, ...(theme.toon ? [theme.toon.coastBand] : [])].filter((color) => color.toLowerCase() !== tokens.land.toLowerCase()) : [];
  if (beyond.length > told(site, SHADERS, 'BEYOND_MAX')) throw new Stop(EXIT_DIFFERS, `web/src/${THEMES}: '${id}' has more grounds beyond the country than the light keeps off`);
  if (glow.burst || theme.toon) throw new Stop(EXIT_DIFFERS, `web/src/${THEMES}: '${id}' now rings its closed schools or is a toon map, which the app's light does not draw`);
  // The style the app draws its lines with is the site's own on a phone (export-style.mjs).
  const lines = JSON.parse(readFileSync(join(REPO, ...`${STYLES}${style}`.split('/')), 'utf8')).layers.filter((layer) => /^us-states(-simple)?$/.test(layer.id) && layer.type === 'line');
  const grays = new Set(lines.map((layer) => Math.max(...channels(layer.paint['line-color'], `${style}: ${layer.id}`))));
  if (lines.length !== 2 || grays.size !== 1) throw new Stop(EXIT_DIFFERS, `${STYLES}${style}: the state lines are not two layers of one color any more`);
  return {
    isFlat: glow.mode === 'flat',
    status: [tokens.closed, tokens.delayed, tokens.remote, tokens.early].map((color, i) => channels(color, `${id}: status ${i}`)),
    outline: channels(glow.outline, `${id}: outline`),
    outlineWidth: glow.outlineWidth,
    beyond: beyond.map((color) => channels(color, `${id}: ground beyond`)),
    ground: channels(tokens.land, `${id}: land`),
    lineGray: [...grays][0],
  };
}

const swiftNumber = (value) => (Number.isInteger(value) ? String(value) : String(value).replace(/e([+-]?)(\d+)$/, 'e$1$2'));
const swiftList = (values) => `[${values.map(swiftNumber).join(', ')}]`;
const swiftStops = (stops) => `[${stops.map(([zoom, value]) => `(${swiftNumber(zoom)}, ${swiftNumber(value)})`).join(', ')}]`;
const swiftHex = (rgb) => `0x${rgb.map((one) => one.toString(16).padStart(2, '0').toUpperCase()).join('')}`;

function numbersSwift(site) {
  const curve = (name) => told(site, CURVES, name);
  const zoomStops = [
    ['coreSigma', "Each light's core: its standard deviation, points.", curve('CORE_SIGMA_STOPS')],
    ['coreFocus', 'The width a core is drawn at, as a share of that.', curve('CORE_FOCUS_STOPS')],
    ['gain', "The light in one core's middle.", curve('GAIN_STOPS')],
    ['haloRadius', "The halo round each light from zoom 9 on: its radius, points, and its light against the core's.", curve('HALO_RADIUS_STOPS')],
    ['haloEnergy', null, curve('HALO_ENERGY_STOPS')],
    ['coreShare', 'How much of the cores is shown sharp, on two pixels a point.', curve('CORE_SHARE_STOPS')],
    ['denseShare', 'How much of them where they pile up inside a field.', curve('DENSE_SHARE_STOPS')],
    ['blendSigma', 'The field the cores make from far out: its standard deviation, points.', curve('BLEND_SIGMA_STOPS')],
    ['glyphRadius', 'The marks of the schools close up: their radius, points.', curve('GLYPH_RADIUS_STOPS')],
  ];
  const single = [
    ['haloSigmaShare', "A halo's standard deviation, as a share of its radius.", curve('HALO_SIGMA_SHARE')],
    ['denseCap', 'The most light the piled cores add, in the light round them.', curve('DENSE_CAP')],
    ['blendLeast', 'The narrowest the field gets, points.', curve('BLEND_MIN_SIGMA_PX')],
    ['blendTexel', 'The widest pixel of the picture the field is made in, points.', curve('BLEND_LEVEL_PX')],
    ['floorOverLines', 'How much brighter than the state lines one light alone is shown from far out.', curve('FLOOR_OVER_LINES')],
    ['floorRoom', null, kept(CURVES, 'FLOOR_ROOM')],
    ['lineGray', "The lines' gray where no other is told, 0 to 1 (by day the steps fall where the night's light would).", curve('LINE_GRAY')],
    ['bloomLongest', 'The coarsest pixel of the bloom, points, and the least weight a step of it is drawn for.', curve('MAX_BLOOM_SCALE_PX')],
    ['bloomLeast', null, curve('MIN_BLOOM_WEIGHT')],
    ['glyphsFrom', 'The zooms the marks come in between.', curve('GLYPH_FADE_START')],
    ['glyphsWhole', null, curve('GLYPH_FADE_END')],
    ['wholeSize', 'The zoom under which the glow gets smaller with the map.', curve('FULL_SIZE_ZOOM')],
    ['footprint', 'What is added to a core for the pixel it falls on, pixels squared; how far it is drawn, in its own width; the narrowest it is drawn, pixels.', kept(CURVES, 'FOOTPRINT_VARIANCE')],
    ['coreReach', null, kept(CURVES, 'CORE_REACH_SIGMAS')],
    ['coreLeast', null, curve('MIN_CORE_DRAWN_PX')],
    ['peak', "The brightest the light gets (luminance), and the site's weights of red, green and blue in it.", told(site, TONEMAP, 'PEAK_LUMINANCE')],
    ['pulseSeconds', "How long a school that has just closed pulses, seconds, and how much wider it gets.", curve('PULSE_SECONDS')],
    ['pulseGrow', null, curve('PULSE_GROW')],
    ['diamond', 'How much bigger than a dot the diamond is; the soft edge round a mark, pixels.', told(site, SHADERS, 'DIAMOND_SCALE')],
    ['markEdge', null, told(site, SHADERS, 'GLYPH_AA_PX')],
    ['targetLargest', 'The most pixels the light is gathered on; the room round the map in it, points; the most pixels a point.', kept(LAYER, 'MAX_LIGHT_TARGET_PX')],
    ['margin', null, kept(LAYER, 'GUARD_CSS_PX')],
    ['resolution', null, curve('LIGHT_RESOLUTION_CAP')],
  ];
  const pairs = [
    ['denseGate', 'The cores at a pixel, and the light round it, over which piled cores are shown.', curve('DENSE_GATE')],
    ['denseField', null, curve('DENSE_FIELD')],
    ['floorFade', 'The zooms over which the floor under one light alone gives way.', curve('FLOOR_FADE')],
  ];
  const lines = [
    '// Made by ios/tools/export-glow.mjs from the site\'s own light (web/src/map/glow, theme/themes.ts), and held to it by its',
    '// --check. Never edited by hand: State/GlowCurves.swift says what each number is for.',
    '',
    '/// The numbers of the site\'s light, by zoom and by look.',
    'enum GlowNumbers {',
    '    typealias Stops = [(zoom: Double, value: Double)]',
    '',
  ];
  const say = (note) => {
    if (note !== null) lines.push(`    /// ${note}`);
  };
  for (const [name, note, stops] of zoomStops) {
    say(note);
    lines.push(`    static let ${name}: Stops = ${swiftStops(stops)}`);
  }
  lines.push('');
  say('The scales of the bloom, points, and the weight of each by zoom.');
  lines.push(`    static let bloomScales: [Double] = ${swiftList(curve('BLOOM_SCALES_PX'))}`);
  lines.push(`    static let bloomWeights: [Stops] = [`);
  const rows = curve('BLOOM_WEIGHT_STOPS');
  curve('BLOOM_SCALES_PX').forEach((_, i) => lines.push(`        ${swiftStops(rows.map(([zoom, weights]) => [zoom, weights[i] ?? 0]))},`));
  lines.push('    ]', '');
  for (const [name, note, value] of single) {
    say(note);
    lines.push(`    static let ${name}: Double = ${swiftNumber(value)}`);
  }
  lines.push(`    static let luma: [Double] = ${swiftList(told(site, COLOR, 'LUMA'))}`);
  for (const [name, note, [from, to]] of pairs) {
    say(note);
    lines.push(`    static let ${name}: (from: Double, to: Double) = (${swiftNumber(from)}, ${swiftNumber(to)})`);
  }
  lines.push('');
  say("By day the light lies on the map in flat steps: where its brightness passes each of these, it has the next one's strength.");
  lines.push(`    static let steps: [Double] = ${swiftList(curve('FLAT_FIELD_STEPS'))}`);
  lines.push(`    static let tones: [Double] = ${swiftList(curve('FLAT_FIELD_TONES'))}`);
  lines.push('');
  say("How big every school's dot is, points, and from which zoom there are any (map/basemap/dots.ts).");
  lines.push(`    static let dotRadius: Stops = ${swiftStops(told(site, DOTS, 'SCHOOL_DOT_RADIUS'))}`);
  lines.push(`    static let dotsFrom: Double = ${swiftNumber(told(site, DOTS, 'SCHOOL_DUST_FROM'))}`);
  lines.push('');
  say("A look's colors: the four statuses', the ink round the marks and its width in points, the grounds beyond the country that the light keeps off, the land, and the state lines' gray of 255.");
  lines.push('    struct Look {', '        let isFlat: Bool', '        let status: [UInt32]', '        let outline: UInt32', '        let outlineWidth: Double', '        let beyond: [UInt32]', '        let ground: UInt32', '        let lineGray: Double', '    }', '');
  for (const look of LOOKS) {
    const one = lookOf(site, look);
    lines.push(`    static let ${look.name} = Look(`);
    lines.push(`        isFlat: ${String(one.isFlat)}, status: [${one.status.map(swiftHex).join(', ')}], outline: ${swiftHex(one.outline)}, outlineWidth: ${swiftNumber(one.outlineWidth)},`);
    lines.push(`        beyond: [${one.beyond.map(swiftHex).join(', ')}], ground: ${swiftHex(one.ground)}, lineGray: ${swiftNumber(one.lineGray)}`);
    lines.push('    )');
  }
  lines.push('}', '');
  return lines.join('\n');
}

const metalNumber = (value) => (Number.isInteger(value) ? `${String(value)}.0` : String(value));

function numbersMsl(site) {
  const constants = [
    ['CORE_EDGE', 'Where a core starts to go to nothing, as a share of its light\'s radius, squared.', told(site, CURVES, 'CORE_EDGE_D2')],
    ['BLOOM_KNEE', 'Light over the first feeds the bloom less and less, up to the second.', told(site, CURVES, 'BLOOM_KNEE')],
    ['BLOOM_LIMIT', null, told(site, CURVES, 'BLOOM_LIMIT')],
    ['FLOOR_ROOM', 'How far past one light\'s own the floor rises.', kept(CURVES, 'FLOOR_ROOM')],
    ['PULSE_SECONDS', 'The pulse of a school that has just closed: seconds, and how much brighter and wider it gets.', told(site, CURVES, 'PULSE_SECONDS')],
    ['PULSE_GAIN', null, kept(CURVES, 'PULSE_GAIN')],
    ['PULSE_GROW', null, told(site, CURVES, 'PULSE_GROW')],
    ['STATUS_DOMINANCE', 'How much the strongest status rules the color where several meet.', told(site, TONEMAP, 'STATUS_DOMINANCE')],
    ['DIAMOND_SCALE', 'How much bigger than a dot the diamond is; the soft edge round a mark, pixels.', told(site, SHADERS, 'DIAMOND_SCALE')],
    ['MARK_EDGE', null, told(site, SHADERS, 'GLYPH_AA_PX')],
  ];
  const lines = [
    '// Made by ios/tools/export-glow.mjs from the site\'s own light (web/src/map/glow), and held to it by its --check.',
    '// Never edited by hand: glow.msl comes right after it.',
    '',
    '#include <metal_stdlib>',
    'using namespace metal;',
    '',
  ];
  for (const [name, note, value] of constants) {
    if (note !== null) lines.push(`// ${note}`);
    lines.push(`constant float ${name} = ${metalNumber(value)};`);
  }
  lines.push('// The weights of red, green and blue in a light\'s brightness.');
  lines.push(`constant float3 LUMA = float3(${told(site, COLOR, 'LUMA').map(metalNumber).join(', ')});`);
  lines.push('');
  return lines.join('\n');
}

async function main(argv) {
  if (argv.length > 1 || (argv.length === 1 && argv[0] !== '--check')) throw new Stop(EXIT_USAGE, 'usage: node ios/tools/export-glow.mjs [--check]');
  const checking = argv.length === 1;
  const started = Date.now();
  const site = await loadSite();
  const problems = [...heldToWatched(), ...structProblems(), ...nightProblems()];
  const files = [[NUMBERS_SWIFT, numbersSwift(site)], [NUMBERS_MSL, numbersMsl(site)]];
  for (const [path, text] of files) {
    const file = join(REPO, ...path.split('/'));
    if (!checking) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
      say(`wrote ${path} (${Buffer.byteLength(text)} bytes)`);
    } else if (existsSync(file) && readFileSync(file, 'utf8') === text) {
      say(`same: ${path} (${Buffer.byteLength(text)} bytes)`);
    } else {
      problems.push(`${path} is not what the site's light makes now: make it again (node ios/tools/export-glow.mjs)`);
    }
  }
  for (const problem of problems) say(`FAILED: ${problem}`);
  if (problems.length > 0) throw new Stop(EXIT_DIFFERS, `${problems.length} ${problems.length === 1 ? 'problem' : 'problems'} above`);
  say(`export-glow: ${files.length} files ${checking ? "match the site's light" : 'written'} (zone ${process.env.TZ}, ${Date.now() - started} ms)`);
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  say(`export-glow: ${error instanceof Stop ? error.message : error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
  process.exitCode = error instanceof Stop ? error.code : EXIT_CANNOT_LOAD;
}

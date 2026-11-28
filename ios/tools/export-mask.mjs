// export-mask.mjs: the site's US mask, written densely for the iPhone app's map engine (M3
// part 1, SPEC r6 2.2 row 4 (a)), and checked against the site's own answers.
//
//   node ios/tools/export-mask.mjs           write the archive
//   node ios/tools/export-mask.mjs --check   write nothing; compare
//
// The site's mask archive (web/public/geo/us-mask.<hash>.pmtiles) is sparse: a tile it does
// not hold takes its nearest stored ancestor's shape (mask/format.ts, mask/source.ts). The
// native engine's PMTiles source has no such rule: it answers a tile the archive does not hold
// with no content. So for every tile at zooms 7 to 12 the camera can show (the map's center
// inside the site's CENTER_BOUNDS, bounds.ts, and one tile of margin each way), this asks the
// site's own tileMask, and writes every tile whose answer is not "inside" (a tile with no
// content is inside, as the engine draws it):
//
//   a tile the site's archive stores    its bytes, byte for byte
//   a tile wholly outside               the site's own wholly-outside tile (mask/pyramid.ts
//                                       OUTSIDE_TILE), stored once
//   a mixed tile                        its ancestor's shape, scaled and cut to the tile by
//                                       tileMask, rounded to whole tile units, encoded with
//                                       the site's own newLayer and encodeTile, the two
//                                       layers as the site's pyramid writes a mixed tile
//
// into ios/SnowlightKit/Sources/SnowlightKit/Map/Styles/us-mask-native.pmtiles, which the
// exported styles' source us-mask-native names (export-style.mjs, row 4 (a)).
//
// The archive is written with the site's encodeHeader and serializeDirectory. The site's own
// writeArchive cannot be called (its Math.min(...) over every tile's zoom overflows the
// stack at this many tiles), so its lines are restated below; their sha256 is compared with
// the one held here, so a change to them fails the check (a warning on the words watch). Two
// things differ from the site's archive on purpose:
//
//   the header's bounds   the written tiles' own extent, with zooms 7 to 12, not the site's
//                         header bounds: the engine makes no tile outside the bounds, and
//                         the site's would leave the mask off north of 49.5 N and south of
//                         24.3 N
//   the metadata          the site's own, key for key: it holds no top-level bounds,
//                         center, minzoom or maxzoom, which the engine would take over the
//                         header's
//
// --check makes the archive again and compares bytes with the committed file, then reads
// the committed file back with the site's own ArchiveReader and checks: every tile in reach
// has the kind the site's tileMask gives it; every tile the site stores is there byte for
// byte; the header's bounds are the union of the written tiles' bounds and its zooms 7 and
// 12; the metadata has the site's keys and no top-level bounds, center, minzoom or maxzoom;
// the archive is within 1,500,000 bytes. Its self-test refuses two samples on every run: an
// archive whose metadata has a top-level bounds, and one whose header's bounds are the
// site's.
//
// Exit codes:
//   0  everything matches (or, when writing, the archive was written)
//   1  the archive differs from what the site's mask makes now, a check failed, or the
//      self-test passed a sample it must refuse
//   2  the site's code could not be loaded or run
//   3  Node is older than 22.18, or the arguments are wrong
//   4  a site file that was loaded lies outside web/src, which the words watch covers
//
// Node's built-in modules only: it needs no `npm ci`.

// The export reads no clock; CI runs it under two odd zones to prove it.
if (process.env.TZ === undefined || process.env.TZ === '' || process.env.TZ === 'UTC') {
  process.env.TZ = 'America/St_Johns';
}

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const EXIT_DIFFERS = 1;
const EXIT_CANNOT_LOAD = 2;
const EXIT_USAGE = 3;
const EXIT_OUTSIDE_WATCH = 4;

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = realpathSync(join(HERE, '..', '..'));
const WEB = join(REPO, 'web');
const SITE = join(WEB, 'src');
const OUT = join(REPO, 'ios', 'SnowlightKit', 'Sources', 'SnowlightKit', 'Map', 'Styles', 'us-mask-native.pmtiles');

/** The archive's cap (SPEC r6 2.2 row 4 (a)): over it, stop and report. */
const CAP_BYTES = 1_500_000;
/** The zooms the archive holds, and its header names. */
const FIRST_ZOOM = 7;
const LAST_ZOOM = 12;
/** The keys of the archive's JSON metadata the engine takes over the header's (pmtiles_file_source.cpp:364-419). */
const ENGINE_KEYS = ['bounds', 'center', 'minzoom', 'maxzoom'];

/** The site file whose writeArchive is restated here, its first line there, and its sha256. */
const WRITER_FILE = 'web/src/map/basemap/mask/pmtiles.ts';
const WRITER_START = 'export function writeArchive(tiles: readonly ArchiveTile[], options: ArchiveOptions): Uint8Array {';
const WRITER_SHA256 = '3eb0fe7637868da7086c68953a981ac112f02930dd5f61858bae44e8352a8a1e';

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

function nodeIsNewEnough() {
  const [major, minor] = process.versions.node.split('.').map((part) => Number(part));
  return major > 22 || (major === 22 && minor >= 18);
}

/** The site's archives gzip their directories and metadata at level 9 (web/scripts/build-us-mask.mjs). */
const gzip = (bytes) => new Uint8Array(gzipSync(bytes, { level: 9 }));
const gunzip = async (bytes) => new Uint8Array(gunzipSync(bytes));

// The site's code ------------------------------------------------------------------------

/**
 * Loads the site's modules the export calls. Nothing may be loaded from outside web/src,
 * which the words watch covers.
 */
async function loadSite() {
  const { reported } = await import('./node-register.mjs');
  const names = [
    'map/basemap/us-mask.ts',
    'map/basemap/bounds.ts',
    'map/basemap/mask/format.ts',
    'map/basemap/mask/source.ts',
    'map/basemap/mask/pmtiles.ts',
    'map/basemap/mask/mvt.ts',
    'map/basemap/mask/pyramid.ts',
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
  return site;
}

/** The site's own lines of writeArchive, from its first line to the closing brace. */
function siteWriterLines() {
  const lines = readFileSync(join(REPO, ...WRITER_FILE.split('/')), 'utf8').split('\n');
  const start = lines.findIndex((line) => line === WRITER_START);
  if (start < 0) throw new Stop(EXIT_DIFFERS, `${WRITER_FILE} has no line '${WRITER_START}': restate the site's writeArchive again`);
  const end = lines.findIndex((line, index) => index > start && line === '}');
  if (end < 0) throw new Stop(EXIT_DIFFERS, `${WRITER_FILE}: writeArchive has no closing brace`);
  return { text: `${lines.slice(start, end + 1).join('\n')}\n`, from: start + 1, to: end + 1 };
}

/** An archive reader over bytes in memory, as the site reads its mask (memoryReader). */
function readerOf(site, name, bytes) {
  const { ArchiveReader, memoryReader } = site['map/basemap/mask/pmtiles.ts'];
  return new ArchiveReader(memoryReader(name, async () => bytes), gunzip);
}

// The site's writeArchive, restated ------------------------------------------------------

function concat(parts) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function contentKey(bytes) {
  // Tiles are small; their bytes as text make an exact key for finding repeats.
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return text;
}

/**
 * The site's writeArchive (pmtiles.ts), restated line for line, with one change: the
 * header's zooms are found by a loop, not by Math.min(...) and Math.max(...) over every
 * tile, which overflow the stack at this many tiles.
 */
function writeArchive(site, tiles, options) {
  const { zxyToTileId, serializeDirectory, encodeHeader, HEADER_BYTES, ROOT_BYTES } = site['map/basemap/mask/pmtiles.ts'];
  const COMPRESSION_NONE = 1;
  const COMPRESSION_GZIP = 2;
  const TILE_TYPE_MVT = 1;
  const sorted = tiles
    .map((tile) => ({ id: zxyToTileId(tile.z, tile.x, tile.y), tile }))
    .sort((a, b) => a.id - b.id);
  const data = [];
  let dataLength = 0;
  const stored = new Map();
  const entries = [];
  for (const { id, tile } of sorted) {
    const previous = entries[entries.length - 1];
    if (previous?.tileId === id) {
      throw new Stop(EXIT_DIFFERS, `pmtiles: tile ${String(tile.z)}/${String(tile.x)}/${String(tile.y)} twice`);
    }
    const content = contentKey(tile.bytes);
    let place = stored.get(content);
    if (place === undefined) {
      place = { offset: dataLength, length: tile.bytes.length };
      stored.set(content, place);
      data.push(tile.bytes);
      dataLength += tile.bytes.length;
    }
    if (previous?.offset === place.offset && previous.tileId + previous.runLength === id) {
      entries[entries.length - 1] = { ...previous, runLength: previous.runLength + 1 };
    } else {
      entries.push({ tileId: id, offset: place.offset, length: place.length, runLength: 1 });
    }
  }

  const metadata = options.gzip(new TextEncoder().encode(JSON.stringify(options.metadata)));
  let root = options.gzip(serializeDirectory(entries));
  let leaves = new Uint8Array(0);
  // Split into leaves, larger each try, until the root fits beside the header.
  for (let leafSize = 4096; HEADER_BYTES + root.length > ROOT_BYTES; leafSize *= 2) {
    const leafParts = [];
    const rootEntries = [];
    let leafOffset = 0;
    for (let i = 0; i < entries.length; i += leafSize) {
      const chunk = entries.slice(i, i + leafSize);
      const leaf = options.gzip(serializeDirectory(chunk));
      rootEntries.push({
        tileId: chunk[0]?.tileId ?? 0,
        offset: leafOffset,
        length: leaf.length,
        runLength: 0,
      });
      leafParts.push(leaf);
      leafOffset += leaf.length;
    }
    root = options.gzip(serializeDirectory(rootEntries));
    leaves = concat(leafParts);
  }

  // The one change: a loop, where the site spreads every zoom into Math.min and Math.max.
  let minZoom = Infinity;
  let maxZoom = -Infinity;
  for (const tile of tiles) {
    minZoom = Math.min(minZoom, tile.z);
    maxZoom = Math.max(maxZoom, tile.z);
  }
  const rootOffset = HEADER_BYTES;
  const metadataOffset = rootOffset + root.length;
  const leafOffset = metadataOffset + metadata.length;
  const tileDataOffset = leafOffset + leaves.length;
  const header = encodeHeader({
    rootOffset,
    rootLength: root.length,
    metadataOffset,
    metadataLength: metadata.length,
    leafOffset,
    leafLength: leaves.length,
    tileDataOffset,
    tileDataLength: dataLength,
    addressedTiles: sorted.length,
    tileEntries: entries.length,
    tileContents: data.length,
    clustered: true,
    internalCompression: COMPRESSION_GZIP,
    tileCompression: COMPRESSION_NONE,
    tileType: TILE_TYPE_MVT,
    minZoom: tiles.length > 0 ? minZoom : 0,
    maxZoom: tiles.length > 0 ? maxZoom : 0,
    bounds: options.bounds,
    center: options.center,
  });
  return concat([header, root, metadata, leaves, ...data]);
}

// The tiles ------------------------------------------------------------------------------

const lonToX = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const latToY = (lat, z) => ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;
const xToLon = (x, z) => (x / 2 ** z) * 360 - 180;
const yToLat = (y, z) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
const e7 = (degrees) => Math.round(degrees * 1e7);

/** Every tile at zooms 7 to 12 the camera can show: CENTER_BOUNDS, and one tile of margin each way. */
function* tilesInReach(site) {
  const [west, south, east, north] = site['map/basemap/bounds.ts'].CENTER_BOUNDS;
  for (let z = FIRST_ZOOM; z <= LAST_ZOOM; z += 1) {
    const x0 = Math.floor(lonToX(west, z)) - 1;
    const x1 = Math.floor(lonToX(east, z)) + 1;
    const y0 = Math.floor(latToY(north, z)) - 1;
    const y1 = Math.floor(latToY(south, z)) + 1;
    for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) yield { z, x, y };
  }
}

/** The site's mask archive, its reader, its header and its metadata. */
async function siteMask(site) {
  const file = site['map/basemap/us-mask.ts'].US_MASK_FILE;
  const path = join(WEB, 'public', ...file.split('/'));
  if (!existsSync(path)) throw new Stop(EXIT_CANNOT_LOAD, `${repoPath(path)} (the site's US_MASK_FILE) is not there`);
  const bytes = new Uint8Array(readFileSync(path));
  const reader = readerOf(site, file, bytes);
  const { header } = await reader.start();
  const metadata = JSON.parse(new TextDecoder().decode(gunzipSync(bytes.subarray(header.metadataOffset, header.metadataOffset + header.metadataLength))));
  return { file, path, bytes, reader, header, metadata };
}

/** The tiles to write, each with the site's kind, and the counts by zoom. */
async function denseTiles(site, mask) {
  const { tileMask } = site['map/basemap/mask/source.ts'];
  const { OUTSIDE_TILE } = site['map/basemap/mask/pyramid.ts'];
  const { newLayer, encodeTile, POLYGON, LINE } = site['map/basemap/mask/mvt.ts'];
  const { MASK_LAYER, BORDER_LAYER } = site['map/basemap/mask/format.ts'];
  const rounded = (part) => part.map(Math.round);
  const tiles = [];
  const counts = new Map();
  for (const { z, x, y } of tilesInReach(site)) {
    if (!counts.has(z)) counts.set(z, { tiles: 0, stored: 0, inside: 0, outside: 0, mixed: 0 });
    const count = counts.get(z);
    count.tiles += 1;
    const own = await mask.reader.tile(z, x, y);
    const answer = await tileMask(mask.reader, z, x, y);
    if (own !== null) {
      count.stored += 1;
      tiles.push({ z, x, y, bytes: own, kind: answer.kind });
      continue;
    }
    count[answer.kind] += 1;
    if (answer.kind === 'outside') {
      tiles.push({ z, x, y, bytes: OUTSIDE_TILE, kind: 'outside' });
    } else if (answer.kind === 'mixed') {
      // As the site's pyramid writes a mixed tile (mask/pyramid.ts): the outside in one
      // polygon, the border in one line feature when there is one.
      const border = answer.border.map(rounded);
      const bytes = encodeTile([
        newLayer(MASK_LAYER, [{ type: POLYGON, parts: answer.rings.map(rounded) }]),
        newLayer(BORDER_LAYER, border.length > 0 ? [{ type: LINE, parts: border }] : []),
      ]);
      tiles.push({ z, x, y, bytes, kind: 'mixed' });
    }
  }
  return { tiles, counts };
}

/** West, south, east, north: the union of the tiles' own bounds. */
function extentOf(tiles) {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const { z, x, y } of tiles) {
    west = Math.min(west, xToLon(x, z));
    east = Math.max(east, xToLon(x + 1, z));
    north = Math.max(north, yToLat(y, z));
    south = Math.min(south, yToLat(y + 1, z));
  }
  return [west, south, east, north];
}

// The checks -----------------------------------------------------------------------------

/** What is wrong with an archive's header and metadata, against the written tiles' extent and the site's metadata. */
function headerProblems(site, bytes, extent, siteMetadata) {
  const { decodeHeader } = site['map/basemap/mask/pmtiles.ts'];
  const problems = [];
  let header;
  let metadata;
  try {
    header = decodeHeader(bytes);
    metadata = JSON.parse(new TextDecoder().decode(gunzipSync(bytes.subarray(header.metadataOffset, header.metadataOffset + header.metadataLength))));
  } catch (error) {
    return [`the archive cannot be read: ${error instanceof Error ? error.message : String(error)}`];
  }
  const got = header.bounds.map(e7);
  const want = extent.map(e7);
  if (got.some((value, i) => value !== want[i])) {
    problems.push(`the header's bounds are ${header.bounds.join(', ')}, not the written tiles' extent ${want.map((value) => value / 1e7).join(', ')}`);
  }
  if (header.minZoom !== FIRST_ZOOM || header.maxZoom !== LAST_ZOOM) {
    problems.push(`the header's zooms are ${header.minZoom} to ${header.maxZoom}, not ${FIRST_ZOOM} to ${LAST_ZOOM}`);
  }
  if (metadata === null || typeof metadata !== 'object' || Array.isArray(metadata)) {
    problems.push('the metadata is not a JSON object');
    return problems;
  }
  for (const key of ENGINE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(metadata, key)) problems.push(`the metadata has a top-level ${key}, which the engine would take over the header's`);
  }
  const keys = Object.keys(metadata).join(', ');
  const siteKeys = Object.keys(siteMetadata).join(', ');
  if (keys !== siteKeys) problems.push(`the metadata's keys are ${keys}, not the site's ${siteKeys}`);
  if (bytes.length > CAP_BYTES) problems.push(`the archive is ${bytes.length} bytes, over the cap of ${CAP_BYTES}`);
  return problems;
}

/**
 * The archive read back with the site's own ArchiveReader: every tile in reach has the site's
 * kind (no content is inside), and every tile the site stores is there byte for byte.
 */
async function readBackProblems(site, bytes, mask) {
  const { tileMask, maskFromTile } = site['map/basemap/mask/source.ts'];
  const reader = readerOf(site, repoPath(OUT), bytes);
  let differ = 0;
  let notStored = 0;
  let checked = 0;
  const examples = [];
  for (const { z, x, y } of tilesInReach(site)) {
    checked += 1;
    const ours = await reader.tile(z, x, y);
    const kind = ours === null ? 'inside' : maskFromTile(ours).kind;
    const answer = await tileMask(mask.reader, z, x, y);
    if (kind !== answer.kind) {
      differ += 1;
      if (examples.length < 5) examples.push(`${z}/${x}/${y} is ${kind}, the site's is ${answer.kind}`);
    }
    const theirs = await mask.reader.tile(z, x, y);
    if (theirs !== null && (ours === null || Buffer.compare(Buffer.from(ours), Buffer.from(theirs)) !== 0)) {
      notStored += 1;
      if (examples.length < 5) examples.push(`${z}/${x}/${y}: the site stores it, and the archive does not hold its bytes`);
    }
  }
  const problems = [];
  if (differ > 0) problems.push(`${differ} tiles in reach whose kind differs from the site's tileMask (${examples.join('; ')})`);
  if (notStored > 0) problems.push(`${notStored} tiles the site stores that are not there byte for byte`);
  return { problems, checked, differ, notStored };
}

/** The two samples the header check must refuse, each made beside the archive it passes. */
function selfTest(site, tiles, extent, mask, archive) {
  const failures = [];
  if (headerProblems(site, archive, extent, mask.metadata).length > 0) failures.push('the archive itself does not pass');
  const samples = [
    ['an archive whose metadata has a top-level bounds', { ...mask.metadata, bounds: extent }, extent],
    ["an archive whose header's bounds are the site's", mask.metadata, mask.header.bounds],
  ];
  let refused = 0;
  for (const [name, metadata, bounds] of samples) {
    const bytes = writeArchive(site, tiles, { metadata, bounds, center: mask.header.center, gzip });
    if (headerProblems(site, bytes, extent, mask.metadata).length === 0) failures.push(`the sample '${name}' was not refused`);
    else refused += 1;
  }
  return { failures, refused, count: samples.length };
}

// Making the archive ---------------------------------------------------------------------

async function main(argv) {
  if (!nodeIsNewEnough()) throw new Stop(EXIT_USAGE, `this needs Node 22.18 or newer to load the site's TypeScript; this is ${process.versions.node}`);
  let checking = false;
  for (const arg of argv) {
    if (arg === '--check') checking = true;
    else throw new Stop(EXIT_USAGE, 'usage: node ios/tools/export-mask.mjs [--check]');
  }
  const started = Date.now();
  const site = await loadSite();
  const problems = [];

  const writer = siteWriterLines();
  const writerSha = sha256(writer.text);
  say(`writeArchive(): ${WRITER_FILE}:${writer.from}-${writer.to}, sha256 ${writerSha}`);
  if (writerSha !== WRITER_SHA256) {
    problems.push(`the site's writeArchive (${WRITER_FILE}:${writer.from}-${writer.to}) is not the one restated here (export-mask.mjs holds ${WRITER_SHA256}): restate it in export-mask.mjs and put its new sha256 there`);
  }

  const mask = await siteMask(site);
  const { MASK_MIN_ZOOM } = site['map/basemap/mask/format.ts'];
  if (MASK_MIN_ZOOM !== FIRST_ZOOM || mask.header.minZoom !== FIRST_ZOOM || mask.header.maxZoom !== LAST_ZOOM) {
    problems.push(`the site's mask is stored at zooms ${mask.header.minZoom} to ${mask.header.maxZoom} (MASK_MIN_ZOOM ${MASK_MIN_ZOOM}), not ${FIRST_ZOOM} to ${LAST_ZOOM}: the native mask's zooms must be ruled again`);
  }
  say(`the site's mask: ${mask.file}, ${mask.bytes.length} bytes, ${mask.header.addressedTiles} tiles, zooms ${mask.header.minZoom} to ${mask.header.maxZoom}, header bounds ${mask.header.bounds.join(', ')}; metadata keys ${Object.keys(mask.metadata).join(', ')}`);
  say(`reach: the map's center inside CENTER_BOUNDS ${site['map/basemap/bounds.ts'].CENTER_BOUNDS.join(', ')}, one tile of margin each way`);

  const { tiles, counts } = await denseTiles(site, mask);
  let total = 0;
  for (const [z, count] of counts) {
    total += count.tiles;
    say(`  z${z}: ${count.tiles} tiles in reach; ${count.stored} stored by the site; not stored: ${count.inside} inside (not written), ${count.outside} outside, ${count.mixed} mixed`);
  }
  const extent = extentOf(tiles);
  const archive = writeArchive(site, tiles, { metadata: mask.metadata, bounds: extent, center: mask.header.center, gzip });
  const { decodeHeader } = site['map/basemap/mask/pmtiles.ts'];
  const header = decodeHeader(archive);
  say(`written: ${tiles.length} of ${total} tiles; ${header.tileContents} distinct contents (${header.tileDataLength} bytes); ${header.tileEntries} directory entries; ${archive.length} bytes in all (cap ${CAP_BYTES})`);
  say(`header: zooms ${header.minZoom} to ${header.maxZoom}; bounds ${header.bounds.join(', ')} (the written tiles' extent); center ${header.center.join(', ')} (the site's); metadata the site's own, keys ${Object.keys(mask.metadata).join(', ')}; gzip level 9, zlib ${process.versions.zlib}`);
  problems.push(...headerProblems(site, archive, extent, mask.metadata));

  const test = selfTest(site, tiles, extent, mask, archive);
  problems.push(...test.failures.map((failure) => `self-test: ${failure}`));
  say(`self-test: ${test.refused} of ${test.count} samples refused${test.failures.length === 0 ? ', and the archive itself passes' : ''}`);

  if (problems.length > 0) {
    for (const problem of problems) say(`FAILED: ${problem}`);
    throw new Stop(EXIT_DIFFERS, `${problems.length} ${problems.length === 1 ? 'problem' : 'problems'} above`);
  }
  if (!checking) {
    const back = await readBackProblems(site, archive, mask);
    if (back.problems.length > 0) {
      for (const problem of back.problems) say(`FAILED: ${problem}`);
      throw new Stop(EXIT_DIFFERS, 'the archive does not give the site\'s answers; nothing was written');
    }
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, archive);
    say(`wrote ${repoPath(OUT)} (${archive.length} bytes; ${back.checked} tiles read back, 0 differ)`);
    say(`export-mask: wrote 1 file (zone ${process.env.TZ}, ${Date.now() - started} ms)`);
    return;
  }
  if (!existsSync(OUT)) throw new Stop(EXIT_DIFFERS, `${repoPath(OUT)} is not there. Make it (node ios/tools/export-mask.mjs)`);
  const committed = new Uint8Array(readFileSync(OUT));
  if (Buffer.compare(Buffer.from(committed), Buffer.from(archive)) !== 0) {
    say(`differs: ${repoPath(OUT)} (${committed.length} bytes, sha256 ${sha256(committed)}) is not what the site's mask makes now (${archive.length} bytes, sha256 ${sha256(archive)})`);
    throw new Stop(EXIT_DIFFERS, "the map's mask archive differs from the site's. Make it again (node ios/tools/export-mask.mjs)");
  }
  say(`same: ${repoPath(OUT)} (${committed.length} bytes)`);
  const back = await readBackProblems(site, committed, mask);
  const again = headerProblems(site, committed, extent, mask.metadata);
  if (back.problems.length > 0 || again.length > 0) {
    for (const problem of [...back.problems, ...again]) say(`FAILED: ${problem}`);
    throw new Stop(EXIT_DIFFERS, 'the committed archive does not give the site\'s answers');
  }
  say(`read back with the site's ArchiveReader: ${back.checked} tiles in reach, ${back.differ} whose kind differs from the site's tileMask; every tile the site stores there byte for byte`);
  say(`export-mask: the archive matches the site's mask (zone ${process.env.TZ}, ${Date.now() - started} ms)`);
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  if (error instanceof Stop) {
    say(`export-mask: ${error.message}`);
    process.exitCode = error.code;
  } else {
    say(`export-mask: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    process.exitCode = EXIT_CANNOT_LOAD;
  }
}

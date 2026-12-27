// archive-server.mjs: a school archive over HTTP, answered as the site's own host answers it, so that a picture of the
// tour shows a map that reads its dots as an app on a phone does (tools/tour.sh, -tour.archive).
//
//   node ios/tools/archive-server.mjs [--log <file>]    serve; the first line printed is the archive's address
//   node ios/tools/archive-server.mjs --check           serve to itself, ask as an app does both ways, and say what came
//
// What it stands for: the site's host zips a file for whoever says that it may ("Accept-Encoding: gzip"), and asked for a
// range it cuts the piece out of the ZIPPED file. An app whose map asked that way got 118 bytes for the archive's first
// 127, and never drew a dot; no picture showed it, since every other map of the tour reads its archive from a file. So
// this server does the same: the piece is of the zipped file wherever the asker allows it, of the file itself where not.
// The file's mark (ETag) is the same for both but for the "W/" of the zipped one, and a mark the asker has already is
// answered with 304, as there.
//
// The archive is made here: 41 made-up schools round Kansas's own name on the map (the tour's -tour.camera near), one
// right on it, in tiles of zoom 9 to 14, in the layer and with the property the app's style reads.
//
// It is reached from this machine alone (127.0.0.1), at a port the system picks. It ends when it is told to (SIGTERM).
//
// Node's built-in modules only: it needs no `npm ci`.

import { appendFileSync } from 'node:fs';
import { createServer, get } from 'node:http';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

/** Kansas's own state-name point, as Tour/Tour.swift has it, and the schools: that place, and forty round it. */
const MIDDLE = [-98.322, 38.181];
const SCHOOLS = [MIDDLE, ...Array.from({ length: 40 }, (_, i) => {
  // Even turns of the golden angle, further and further out: no two dots touch at zoom 10.
  const turn = (i + 1) * 2.399963;
  const far = 0.028 * Math.sqrt(i + 1);
  return [MIDDLE[0] + (Math.cos(turn) * far) / Math.cos((MIDDLE[1] * Math.PI) / 180), MIDDLE[1] + Math.sin(turn) * far];
})];
const ZOOMS = [9, 10, 11, 12, 13, 14];
const EXTENT = 4096;

// The archive (the PMTiles format, version 3; its tiles are Mapbox vector tiles) --------------

function varint(value) {
  const bytes = [];
  let left = value;
  while (left > 127) {
    bytes.push((left % 128) + 128);
    left = Math.floor(left / 128);
  }
  bytes.push(left);
  return bytes;
}
const number = (field, value) => [...varint(field * 8), ...varint(value)];
const block = (field, bytes) => [...varint(field * 8 + 2), ...varint(bytes.length), ...bytes];
const text = (field, value) => block(field, [...Buffer.from(value, 'utf8')]);
const zigzag = (value) => (value < 0 ? -value * 2 - 1 : value * 2);

/** A place in a zoom's tiles: 1.5 is the middle of the second. */
function inTiles([lon, lat], zoom) {
  const sine = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * 2 ** zoom, (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * 2 ** zoom];
}

/** One tile: the layer `schools`, a point a school with its id. */
function tileOf(points) {
  const features = points.map(({ x, y, id }) => block(2, [...block(2, [...varint(0), ...varint(id)]), ...number(3, 1), ...block(4, [...varint(9), ...varint(zigzag(x)), ...varint(zigzag(y))])]));
  const values = SCHOOLS.map((_, id) => block(4, text(1, `made-up-${id}`)));
  return Buffer.from(block(3, [...text(1, 'schools'), ...features.flat(), ...text(3, 'id'), ...values.flat(), ...number(5, EXTENT), ...number(15, 2)]));
}

/** A tile's number in an archive: along the Hilbert curve of its zoom, after all the zooms further out. */
function tileNumber(zoom, column, row) {
  let [x, y, along] = [column, row, (4 ** zoom - 1) / 3];
  for (let side = 2 ** (zoom - 1); side >= 1; side /= 2) {
    const right = (x & side) > 0 ? 1 : 0;
    const down = (y & side) > 0 ? 1 : 0;
    along += side * side * ((3 * right) ^ down);
    if (down === 0) {
      if (right === 1) [x, y] = [2 ** zoom - 1 - x, 2 ** zoom - 1 - y];
      [x, y] = [y, x];
    }
  }
  return along;
}

function archive() {
  const tiles = [];
  for (const zoom of ZOOMS) {
    const held = new Map();
    SCHOOLS.forEach((place, id) => {
      const [x, y] = inTiles(place, zoom);
      const key = `${Math.floor(x)}/${Math.floor(y)}`;
      if (!held.has(key)) held.set(key, []);
      held.get(key).push({ id, x: Math.round((x % 1) * EXTENT), y: Math.round((y % 1) * EXTENT) });
    });
    for (const [key, points] of held) {
      const [column, row] = key.split('/').map(Number);
      tiles.push({ at: tileNumber(zoom, column, row), bytes: gzipSync(tileOf(points)) });
    }
  }
  tiles.sort((a, b) => a.at - b.at);
  const steps = tiles.map((tile, i) => tile.at - (i === 0 ? 0 : tiles[i - 1].at));
  const root = gzipSync(Buffer.from([...varint(tiles.length), ...steps.flatMap(varint), ...tiles.flatMap(() => varint(1)), ...tiles.flatMap((tile) => varint(tile.bytes.length)), ...tiles.flatMap((_, i) => varint(i === 0 ? 1 : 0))]));
  const about = gzipSync(Buffer.from(JSON.stringify({ name: 'made-up schools', vector_layers: [{ id: 'schools', fields: { id: 'String' }, minzoom: ZOOMS[0], maxzoom: ZOOMS.at(-1) }] })));
  const data = Buffer.concat(tiles.map((tile) => tile.bytes));
  const head = Buffer.alloc(127);
  head.write('PMTiles', 0, 'latin1');
  head.writeUInt8(3, 7);
  const lengths = [127, root.length, 127 + root.length, about.length, 127 + root.length + about.length, 0, 127 + root.length + about.length, data.length, tiles.length, tiles.length, tiles.length];
  lengths.forEach((value, i) => head.writeBigUInt64LE(BigInt(value), 8 + i * 8));
  // Its tiles in their order, its lists and its tiles zipped, vector tiles, and the zooms.
  [1, 2, 2, 1, ZOOMS[0], ZOOMS.at(-1)].forEach((value, i) => head.writeUInt8(value, 96 + i));
  [MIDDLE[0] - 0.5, MIDDLE[1] - 0.5, MIDDLE[0] + 0.5, MIDDLE[1] + 0.5].forEach((value, i) => head.writeInt32LE(Math.round(value * 1e7), 102 + i * 4));
  head.writeUInt8(10, 118);
  MIDDLE.forEach((value, i) => head.writeInt32LE(Math.round(value * 1e7), 119 + i * 4));
  return Buffer.concat([head, root, about, data]);
}

// The host -------------------------------------------------------------------------------------

function serve(log) {
  const plain = archive();
  const zipped = gzipSync(plain);
  const name = `/schools.${createHash('sha256').update(plain).digest('hex').slice(0, 10)}.pmtiles`;
  const mark = `"6b315c07-${plain.length.toString(16)}"`;
  const server = createServer((request, response) => {
    if (request.url !== name) {
      response.writeHead(404).end();
      return;
    }
    const allowed = String(request.headers['accept-encoding'] ?? '');
    const zips = /\bgzip\b/.test(allowed);
    const file = zips ? zipped : plain;
    const range = String(request.headers.range ?? '');
    const say = (status) => log(`${request.method} range "${range}" accept-encoding "${allowed}" if-none-match "${request.headers['if-none-match'] ?? ''}" -> ${status}${zips ? ' zipped' : ' plain'}`);
    const headers = { 'Content-Type': 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'max-age=600', Vary: 'Accept-Encoding', ETag: zips ? `W/${mark}` : mark, ...(zips ? { 'Content-Encoding': 'gzip' } : {}) };
    if (String(request.headers['if-none-match'] ?? '').includes(mark)) {
      say(304);
      response.writeHead(304, headers).end();
      return;
    }
    const piece = /^bytes=(\d+)-(\d+)$/.exec(range);
    if (piece === null) {
      say(200);
      response.writeHead(200, { ...headers, 'Content-Length': file.length }).end(file);
      return;
    }
    const [from, to] = [Number(piece[1]), Math.min(Number(piece[2]), file.length - 1)];
    if (from > to) {
      say(416);
      response.writeHead(416, { 'Content-Range': `bytes */${file.length}` }).end();
      return;
    }
    say(206);
    response.writeHead(206, { ...headers, 'Content-Range': `bytes ${from}-${to}/${file.length}`, 'Content-Length': to - from + 1 }).end(file.subarray(from, to + 1));
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ server, plain, zipped, address: `http://127.0.0.1:${server.address().port}${name}` })));
}

/** Asks the server as an app does, and holds what comes to what the site's own host was seen to send. */
async function check() {
  const { server, plain, zipped, address } = await serve(() => {});
  const ask = (headers) => new Promise((done, fail) => {
    get(address, { headers }, (response) => {
      const parts = [];
      response.on('data', (part) => parts.push(part));
      response.on('end', () => done({ status: response.statusCode, headers: response.headers, body: Buffer.concat(parts) }));
    }).on('error', fail);
  });
  const first = { Range: 'bytes=0-126' };
  const [asPhones, asItLies] = [await ask({ ...first, 'Accept-Encoding': 'gzip, deflate' }), await ask({ ...first, 'Accept-Encoding': 'identity' })];
  const kept = await ask({ ...first, 'Accept-Encoding': 'identity', 'If-None-Match': asPhones.headers.etag });
  server.close();
  const problems = [];
  const held = (what, isSo) => { if (!isSo) problems.push(what); };
  held('the first piece, zips allowed, is not of the zipped file', asPhones.status === 206 && asPhones.headers['content-encoding'] === 'gzip' && asPhones.body.equals(zipped.subarray(0, 127)) && asPhones.headers['content-range'] === `bytes 0-126/${zipped.length}`);
  held('the first piece, no zips allowed, is not of the file itself', asItLies.status === 206 && asItLies.headers['content-encoding'] === undefined && asItLies.body.equals(plain.subarray(0, 127)) && asItLies.body.toString('latin1', 0, 7) === 'PMTiles');
  held('a mark the asker has is not answered with 304', kept.status === 304);
  // What the archive says of itself: the list of its tiles is where its head has it, and holds as many as it says.
  const long = (at) => Number(plain.readBigUInt64LE(at));
  held("the archive's list of tiles is not where its head says", gunzipSync(plain.subarray(long(8), long(8) + long(16)))[0] === long(80) && long(56) + long(64) === plain.length);
  for (const problem of problems) process.stdout.write(`archive-server: ${problem}\n`);
  if (problems.length === 0) process.stdout.write(`archive-server: ${SCHOOLS.length} made-up schools in ${long(80)} tiles, ${plain.length} bytes; zipped or as it lies, as it is asked for\n`);
  return problems.length === 0 ? 0 : 1;
}

const argv = process.argv.slice(2);
if (argv.length === 1 && argv[0] === '--check') {
  process.exitCode = await check();
} else if (argv.length === 0 || (argv.length === 2 && argv[0] === '--log')) {
  const { address } = await serve((line) => { if (argv[1] !== undefined) appendFileSync(argv[1], `${line}\n`); });
  process.stdout.write(`${address}\n`);
} else {
  process.stdout.write('usage: node ios/tools/archive-server.mjs [--check | --log <file>]\n');
  process.exitCode = 3;
}

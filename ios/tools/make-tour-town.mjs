// make-tour-town.mjs: the street tiles of the picture tour's made-up town, four small vector tiles, so
// that a picture can show My School over a map with streets on it and still make no request.
//
//   node ios/tools/make-tour-town.mjs            write them
//   node ios/tools/make-tour-town.mjs --check    write nothing; fail if a tile differs
//
// They are the four tiles of zoom 11 round the place of the tour's My School fixtures, where the fixture
// tour-map-town has its schools: a freeway, main roads and small ones, a river, a lake, a park and two
// names. Nothing in them is of a real place: every line is drawn here, by hand, over an empty field.
// The layers and their properties are the ones both of the app's styles read from the street tiles
// (OpenMapTiles' names; Map/Styles/light.json, dark.json).
//
// They go to ios/SnowlightCore/Tests/SnowlightCoreTests/Fixtures/tour/tiles/, the tour's fixtures, as
// town-<zoom>-<column>-<row>.mvt; ios/tools/sync-fixtures.mjs then writes them into the debug tour's
// code, and Tour.mapSources puts each where the style asks for it.
//
// Exit codes: 0 written, or every tile as it should be; 1 a tile differs; 3 wrong usage.
//
// Node's built-in modules only: it needs no `npm ci`.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const TILES = join(HERE, '..', 'SnowlightCore', 'Tests', 'SnowlightCoreTests', 'Fixtures', 'tour', 'tiles');

const ZOOM = 11;
/** The first of the two columns, and of the two rows. */
const COLUMN = 550;
const ROW = 827;
/** A tile's own units, across and down. */
const EXTENT = 4096;

// The town, in tiles across and down from the corner of the first one: the school is at 0.969, 0.978.

/** A smooth line through these points: eight steps between each two (Catmull and Rom's curve). */
function curve(points) {
  const at = (i) => points[Math.min(Math.max(i, 0), points.length - 1)];
  const line = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let step = 0; step < 8; step += 1) {
      const t = step / 8;
      line.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)));
    }
  }
  line.push(points[points.length - 1]);
  return line;
}

const road = (kind, points) => ({ layer: 'transportation', type: 2, tags: { class: kind }, points });

const FEATURES = [
  { layer: 'landcover', type: 3, tags: { class: 'grass', subclass: 'park' }, points: [[1.1, 0.8], [1.19, 0.79], [1.21, 0.86], [1.15, 0.9], [1.09, 0.87]] },
  { layer: 'water', type: 3, tags: { class: 'lake' }, points: curve([[0.7, 0.8], [0.76, 0.77], [0.82, 0.79], [0.83, 0.84], [0.78, 0.87], [0.74, 0.92], [0.69, 0.9], [0.67, 0.84], [0.7, 0.8]]).slice(0, -1) },
  { layer: 'waterway', type: 2, tags: { class: 'river' }, points: curve([[0.76, 0.9], [0.8, 1.02], [0.9, 1.09], [1.02, 1.1], [1.14, 1.17], [1.3, 1.16], [1.5, 1.24], [1.9, 1.3]]) },
  { layer: 'waterway', type: 2, tags: { class: 'river' }, points: curve([[0.1, 0.4], [0.35, 0.52], [0.5, 0.66], [0.62, 0.74], [0.71, 0.81]]) },
  road('motorway', curve([[0.1, 1.42], [0.5, 1.27], [0.8, 1.16], [1.06, 0.99], [1.25, 0.83], [1.5, 0.67], [1.9, 0.5]])),
  road('primary', curve([[0.1, 0.95], [0.5, 0.99], [0.8, 0.965], [1.0, 0.95], [1.2, 0.97], [1.5, 0.93], [1.9, 0.97]])),
  road('primary', curve([[0.93, 0.1], [0.95, 0.5], [0.94, 0.75], [0.945, 0.95], [0.96, 1.15], [0.93, 1.4], [0.95, 1.9]])),
  road('secondary', curve([[0.3, 0.6], [0.6, 0.7], [0.94, 0.75], [1.2, 0.73], [1.5, 0.8], [1.9, 0.78]])),
  road('secondary', curve([[1.24, 0.3], [1.22, 0.73], [1.2, 0.97], [1.23, 1.3], [1.21, 1.8]])),
  road('secondary', curve([[0.3, 1.1], [0.64, 1.09], [0.96, 1.15], [1.23, 1.22], [1.6, 1.2]])),
  road('secondary', curve([[0.63, 0.3], [0.62, 0.7], [0.64, 0.98], [0.62, 1.09], [0.66, 1.5]])),
  road('tertiary', [[0.945, 0.88], [1.21, 0.88]]),
  road('tertiary', [[0.943, 0.82], [1.215, 0.81]]),
  road('tertiary', [[0.947, 1.02], [1.2, 1.03]]),
  road('tertiary', [[1.02, 0.75], [1.03, 0.95], [1.03, 1.03]]),
  road('tertiary', [[1.11, 0.74], [1.12, 0.96], [1.11, 1.03]]),
  road('tertiary', [[0.86, 0.73], [0.87, 0.96], [0.88, 1.08], [0.87, 1.14]]),
  road('tertiary', [[0.64, 1.02], [0.8, 1.03], [0.947, 1.02]]),
  road('tertiary', [[1.21, 0.88], [1.36, 0.89], [1.48, 0.93]]),
  road('tertiary', [[1.33, 0.75], [1.35, 0.96], [1.34, 1.21]]),
  { layer: 'place', type: 1, tags: { class: 'town', name: 'Synthetic Town', rank: 11 }, points: [[1.27, 1.05]] },
  { layer: 'place', type: 1, tags: { class: 'village', name: 'Synthetic Village', rank: 12 }, points: [[0.735, 1.065]] },
];

// A vector tile's bytes (Mapbox Vector Tile 2.1) ---------------------------------------------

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

/** A feature's shape in a tile's units: move to the first point, a line to each other, and closed if an area. */
function geometry(feature, column, row) {
  const points = feature.points.map(([x, y]) => [Math.round((x - column) * EXTENT), Math.round((y - row) * EXTENT)]);
  if (feature.type === 3) {
    // An area's outer ring runs with a positive area, as the format asks.
    const area = points.reduce((sum, [x, y], i) => {
      const [nextX, nextY] = points[(i + 1) % points.length];
      return sum + x * nextY - nextX * y;
    }, 0);
    if (area < 0) points.reverse();
  }
  const steps = [];
  let [lastX, lastY] = [0, 0];
  points.forEach(([x, y], i) => {
    if (i === 0) steps.push(1 * 8 + 1);
    if (i === 1) steps.push((points.length - 1) * 8 + 2);
    steps.push(zigzag(x - lastX), zigzag(y - lastY));
    [lastX, lastY] = [x, y];
  });
  if (feature.type === 3) steps.push(1 * 8 + 7);
  return steps;
}

/** A tile: every line and area whole, since the map cuts them at the tile's edge, and a name only in its own. */
function tile(column, row) {
  const own = FEATURES.filter(({ type, points: [[x, y]] }) => type !== 1 || (Math.floor(x) === column && Math.floor(y) === row));
  const layers = [...new Set(own.map(({ layer }) => layer))];
  return Buffer.from(
    layers.flatMap((name) => {
      const keys = [];
      const values = [];
      const place = (list, value) => {
        if (!list.includes(value)) list.push(value);
        return list.indexOf(value);
      };
      const features = own
        .filter(({ layer }) => layer === name)
        .flatMap((feature) => {
          const tags = Object.entries(feature.tags).flatMap(([key, value]) => [place(keys, key), place(values, value)]);
          return block(2, [...block(2, tags.flatMap(varint)), ...number(3, feature.type), ...block(4, geometry(feature, column, row).flatMap(varint))]);
        });
      return block(3, [
        ...text(1, name),
        ...features,
        ...keys.flatMap((key) => text(3, key)),
        ...values.flatMap((value) => block(4, typeof value === 'number' ? number(5, value) : text(1, value))),
        ...number(5, EXTENT),
        ...number(15, 2),
      ]);
    }),
  );
}

function main(argv) {
  if (argv.length > 1 || (argv.length === 1 && argv[0] !== '--check')) {
    process.stdout.write('usage: node ios/tools/make-tour-town.mjs [--check]\n');
    return 3;
  }
  let differing = 0;
  for (const column of [0, 1]) {
    for (const row of [0, 1]) {
      const name = `town-${ZOOM}-${COLUMN + column}-${ROW + row}.mvt`;
      const path = join(TILES, name);
      const bytes = tile(column, row);
      if (argv[0] !== '--check') {
        writeFileSync(path, bytes);
        process.stdout.write(`wrote ${name}, ${bytes.length} bytes\n`);
      } else if (!existsSync(path) || !readFileSync(path).equals(bytes)) {
        process.stdout.write(`differs: ${name} is not what make-tour-town.mjs makes\n`);
        differing += 1;
      }
    }
  }
  if (argv[0] === '--check' && differing === 0) process.stdout.write('tour town: its four street tiles are as they should be\n');
  return differing > 0 ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));

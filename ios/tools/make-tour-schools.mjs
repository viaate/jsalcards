// make-tour-schools.mjs: the schools of a made-up country, for the picture tour's pictures of a map on which every
// school is a dot (-tour.dots shown, Tour/TourMap.swift).
//
//   node ios/tools/make-tour-schools.mjs            write them
//   node ios/tools/make-tour-schools.mjs --check    write nothing; fail if the file differs
//
// None of them is a real school's place: 30,000 are thrown by a fixed run of numbers over the map's own land
// (Map/Styles/us-lines.json), most of them round its cities (us-names.json), the more the bigger the city, and the
// rest over the open country, the more the further east; and 120 round the tour's made-up town (make-tour-town.mjs).
//
// They go to ios/SnowlightCore/Tests/SnowlightCoreTests/Fixtures/tour/tour-map-schools.bin, four bytes a school, as
// SnowlightCore's MapLiveFixture.swift reads them; ios/tools/sync-fixtures.mjs then writes them into the debug tour's
// code.
//
// Exit codes: 0 written, or the file as it should be; 1 it differs; 3 wrong usage.
//
// Node's built-in modules only: it needs no `npm ci`.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const STYLES = join(HERE, '..', 'SnowlightKit', 'Sources', 'SnowlightKit', 'Map', 'Styles');
const FILE = join(HERE, '..', 'SnowlightCore', 'Tests', 'SnowlightCoreTests', 'Fixtures', 'tour', 'tour-map-schools.bin');

/** The box the places are counted in (SchoolPoints.decode(madeUp:)), in degrees. */
const BOX = { west: -125, east: -66, south: 24, north: 50 };
const SCHOOLS = 30000;
/** Of ten schools, how many stand round a city. */
const IN_CITIES = 0.68;
/** The made-up town's own school, and how many stand round it. */
const TOWN = [-83.137664, 32.57856];
const ROUND_TOWN = 120;

/** A fixed run of numbers from 0 to 1 (mulberry32). */
function run(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The land's outlines as edges, by the row of a tenth of a degree they cross, so that a place is judged by few of them. */
function landRows() {
  const land = JSON.parse(readFileSync(join(STYLES, 'us-lines.json'), 'utf8')).features.find((one) => one.properties.kind === 'land');
  const rows = new Map();
  for (const ring of land.geometry.coordinates.flat()) {
    for (let i = 1; i < ring.length; i += 1) {
      const [a, b] = [ring[i - 1], ring[i]];
      const [low, high] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
      for (let row = Math.floor(low * 10); row <= Math.floor(high * 10); row += 1) {
        if (!rows.has(row)) rows.set(row, []);
        rows.get(row).push([a, b]);
      }
    }
  }
  return rows;
}

function schools() {
  const next = run(20270111);
  const rows = landRows();
  const isLand = (lon, lat) => {
    let inside = false;
    for (const [a, b] of rows.get(Math.floor(lat * 10)) ?? []) {
      if (a[1] > lat !== b[1] > lat && lon < a[0] + ((b[0] - a[0]) * (lat - a[1])) / (b[1] - a[1])) inside = !inside;
    }
    return inside;
  };
  const cities = JSON.parse(readFileSync(join(STYLES, 'us-names.json'), 'utf8')).features.map((one) => ({ at: one.geometry.coordinates, weight: 1 / (one.properties.rank + 6) }));
  const whole = cities.reduce((sum, city) => sum + city.weight, 0);
  const oneCity = () => {
    let left = next() * whole;
    return cities.find((city) => (left -= city.weight) < 0) ?? cities[0];
  };
  /** A place round another: the most close by, and fewer the further out, `reach` degrees on the average. */
  const near = ([lon, lat], reach) => {
    const far = -Math.log(1 - next()) * reach;
    const turn = next() * 2 * Math.PI;
    return [lon + (Math.cos(turn) * far) / Math.cos((lat * Math.PI) / 180), lat + Math.sin(turn) * far];
  };
  const places = [];
  while (places.length < SCHOOLS) {
    let place;
    if (next() < IN_CITIES) {
      const city = oneCity();
      place = near(city.at, 0.12 + city.weight * 2.4);
    } else {
      place = [BOX.west + next() * (BOX.east - BOX.west), BOX.south + next() * (BOX.north - BOX.south)];
      // The open country: the plains and the mountains are nearly empty.
      const east = Math.min(Math.max((place[0] + 103) / 12, 0), 1);
      if (next() > 0.06 + 0.94 * east) continue;
    }
    if (isLand(...place)) places.push(place);
  }
  for (let i = 0; i < ROUND_TOWN; i += 1) places.push(near(TOWN, 0.12));
  return places;
}

function main(argv) {
  const checks = argv.length === 1 && argv[0] === '--check';
  if (argv.length > 0 && !checks) {
    process.stdout.write('usage: node ios/tools/make-tour-schools.mjs [--check]\n');
    return 3;
  }
  const places = schools();
  const bytes = Buffer.alloc(places.length * 4);
  const part = (value, from, to) => Math.min(Math.max(Math.round(((value - from) / (to - from)) * 65535), 0), 65535);
  places.forEach(([lon, lat], index) => {
    bytes.writeUInt16LE(part(lon, BOX.west, BOX.east), index * 4);
    bytes.writeUInt16LE(part(lat, BOX.south, BOX.north), index * 4 + 2);
  });
  if (checks) {
    const same = existsSync(FILE) && readFileSync(FILE).equals(bytes);
    process.stdout.write(same ? `the made-up country's ${places.length} schools are as this script makes them\n` : 'the made-up country differs from what this script makes: run node ios/tools/make-tour-schools.mjs, then sync-fixtures.mjs\n');
    return same ? 0 : 1;
  }
  writeFileSync(FILE, bytes);
  process.stdout.write(`wrote ${places.length} schools, ${bytes.length} bytes\n`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));

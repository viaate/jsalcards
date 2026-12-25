// @ts-check
/**
 * The live files a measured visit reads (perf/open/measure.mjs): the real ones as the live host
 * gave them, or, made from their shape and never published, SYNTHETIC days: a calm school day
 * and a storm with thousands of closings.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PREDICTION_PARTS, partOf, partPath } from '../../src/data/open-address.ts';

const LIVE_ROOT = 'https://viaate.github.io/snowlight-live/v1/';
/** SYNTHETIC scenes: a Tuesday in January, 6:40 AM in the Central zone. */
const NOW = '2027-01-12T12:40:00Z';
const DAYS = ['2027-01-12', '2027-01-13'];

/** @param {string} path @param {unknown} value */
function write(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value));
}

/** The real live files, fetched once into `out`. @param {string} out */
async function fetchReal(out) {
  if (existsSync(join(out, 'predictions/latest.json'))) return;
  /** @param {string} path */
  const get = async (path) => {
    const response = await fetch(`${LIVE_ROOT}${path}`);
    if (!response.ok) throw new Error(`${path}: HTTP ${String(response.status)}`);
    const text = await response.text();
    write(join(out, path), text);
    return JSON.parse(text);
  };
  await get('live/closings.json');
  const { standing } = await get('predictions/latest.json');
  if (typeof standing === 'string') await get(`predictions/standing/${standing}.json`);
}

/** The directory's ids, as this checkout's data has them (web/public/data). */
function directoryIds() {
  const folder = fileURLToPath(new URL('../../public/data/schools/', import.meta.url));
  const name = readdirSync(folder).find((file) => /^meta\..*json$/.test(file));
  if (name === undefined) throw new Error('web/public/data/schools holds no meta.json');
  const { ids, districts } = JSON.parse(readFileSync(join(folder, name), 'utf8'));
  return { schools: ids, districts: districts.ids };
}

/**
 * Writes the scene's chances cut in parts, as the pipeline publishes them
 * (pipeline/snowlight/predict/parts.py).
 * @param {string} dir
 */
function cutParts(dir) {
  const { districts, schools, outlooks, ...shared } = JSON.parse(
    readFileSync(join(dir, 'predictions/latest.json'), 'utf8'),
  );
  const ids = directoryIds();
  for (let part = 0; part < PREDICTION_PARTS; part++) {
    /** @type {number[]} */
    const used = [];
    const number = (/** @type {number} */ index) => {
      if (!used.includes(index)) used.push(index);
      return used.indexOf(index);
    };
    /** @type {number[]} */
    const rows = [];
    /** @type {{ school: number, days: number[] }[]} */
    const own = [];
    for (const [row, entry] of schools.entries()) {
      if (partOf(ids.schools[entry.school]) !== part) continue;
      rows.push(row);
      own.push({ ...entry, days: entry.days.map(number) });
    }
    write(join(dir, partPath(part)), {
      ...shared,
      districts: districts.filter(
        (/** @type {{ district: number }} */ entry) =>
          partOf(ids.districts[entry.district]) === part,
      ),
      part,
      parts: PREDICTION_PARTS,
      school_rows: rows,
      schools: own,
      outlooks: used.map((index) => outlooks[index]),
    });
  }
}

/** A number from 0 to 1 that looks like chance and is the same each time. @param {number} i */
const mixed = (i) => (Math.imul(i + 1, 2654435761) >>> 0) / 2 ** 32;

/** SYNTHETIC: a storm day's forecast, `i` varying it. @param {number} i @param {string} at */
function forecast(i, at) {
  const snow = 10 + (i % 50);
  const least = [0.3, 0.8, 1.6, 2.7, 3.9, 5, 6, 6.8, 7.3].map((n) =>
    Number((n + (i % 7) / 10).toFixed(1)),
  );
  return {
    state: 'forecast',
    p_no_school: (48 + snow - 10) / 100,
    p_delay: 0.05 + (i % 14) / 100,
    reasons: [0],
    night: { least, low: 7, high: 8, heavy: [2, 6] },
    why: {
      base: {
        kind: 'alert',
        points: 38,
        alert: 'winter_storm_warning',
        borrowed: false,
        live: false,
      },
      reasons: [{ kind: 'snow_total', points: snow, low: 6, high: 8, overnight: false, at }],
    },
  };
}

/**
 * Writes the scenes under `dir` and returns each one's folder and the time a visit is at.
 * @param {string} dir
 */
export async function scenes(dir) {
  const real = join(dir, 'break');
  await fetchReal(real);
  /** @param {string} path */
  const read = (path) => JSON.parse(readFileSync(join(real, path), 'utf8'));
  const closings = read('live/closings.json');
  const predictions = read('predictions/latest.json');
  const newest = [closings.generated_at, predictions.generated_at].sort().at(-1);
  const made = '2027-01-12T12:20:00Z';
  const parted = join(dir, 'parted');
  if (!existsSync(join(parted, 'predictions/latest.json'))) {
    const { standing } = predictions;
    for (const path of [
      'live/closings.json',
      'predictions/latest.json',
      ...(typeof standing === 'string' ? [`predictions/standing/${standing}.json`] : []),
    ])
      write(join(parted, path), readFileSync(join(real, path), 'utf8'));
    cutParts(parted);
  }
  for (const [name, every] of /** @type {const} */ ([
    ['calm', 0],
    ['storm', 3],
  ])) {
    const outlooks =
      every === 0 ? predictions.outlooks : [{ state: 'no_threat' }, forecast(3, made)];
    write(join(dir, name, 'predictions/latest.json'), {
      ...predictions,
      generated_at: made,
      days: DAYS,
      ...(every === 0 ? {} : { night_at: '2027-01-12T11:00:00Z' }),
      outlooks,
      districts: predictions.districts.map((/** @type {{ district: number }} */ row) => ({
        ...row,
        days: DAYS.map((_, day) =>
          every !== 0 && (row.district + 1) % every === 0
            ? forecast(row.district + day, made)
            : { state: 'no_threat' },
        ),
      })),
      schools: predictions.schools.map((/** @type {{ school: number }} */ row) => ({
        ...row,
        days: row.school % 3 === 0 && every !== 0 ? [1, 1] : [0, 0],
      })),
    });
    if (typeof predictions.standing === 'string') {
      const path = `predictions/standing/${predictions.standing}.json`;
      write(join(dir, name, path), readFileSync(join(real, path), 'utf8'));
    }
    const step = every === 0 ? 30_000 : 10;
    const rows = Math.floor((closings.directory.schools - 1) / step);
    const column = (/** @type {(i: number) => unknown} */ of) =>
      Array.from({ length: rows }, (_, i) => of(i));
    write(join(dir, name, 'live/closings.json'), {
      ...closings,
      generated_at: '2027-01-12T12:35:00Z',
      days: [
        {
          day: DAYS[0],
          gaps: column((i) => Math.floor(step * (0.5 + mixed(i) / 2))),
          statuses: column((i) => (mixed(i + 7) > 0.8 ? 2 : 0)),
          announced: column((i) => 60 + Math.floor(mixed(i + 13) * 700)),
          reasons: column((i) => (mixed(i + 29) > 0.7 ? null : 0)),
          shifts: [],
          clocks: [],
          details: [],
          manual: [],
        },
      ],
    });
    cutParts(join(dir, name));
  }
  const now = new Date(Date.parse(newest) + 60_000).toISOString();
  return {
    break: { dir: parted, now },
    /** The same day from a live host that publishes no parts. */
    whole: { dir: real, now },
    calm: { dir: join(dir, 'calm'), now: NOW },
    storm: { dir: join(dir, 'storm'), now: NOW },
  };
}

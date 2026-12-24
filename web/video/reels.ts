/**
 * Plans the reels of a day schools closed: `npm run reels -- --day 2026-12-15 --plan plan.json`.
 *
 * Reads the site's public files, picks which areas get a reel (area.ts), when it goes out
 * (when.ts) and what is written under it (caption.ts, towns.ts), and writes that as JSON. It draws
 * nothing and posts nothing. docs/reels.md has the whole run.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

import { choose, hardest } from './area.ts';
import type { Hit } from './area.ts';
import { captionOf, sentences, tagsOf } from './caption.ts';
import { reasonsOf, told } from './day.ts';
import type { Schools } from './day.ts';
import { stateOf } from './place.ts';
import type { Shape } from './place.ts';
import { isDay, readDay, sameStamp } from './record.ts';
import { readRows } from './rows.ts';
import { dayFile, readSite } from './site.ts';
import { citiesOf, townsOf } from './towns.ts';
import type { Named, Row } from './towns.ts';
import { isTold, outAt } from './when.ts';
import { numberText } from './words.ts';

const here = import.meta.dirname;
const CACHE = join(here, 'out/cache');

/** A file of the map's own, named by its content. */
function geo(name: string): unknown {
  const folder = join(here, '../public/geo');
  const [file, second] = readdirSync(folder).filter((each) => each.startsWith(`${name}.`));
  if (file === undefined || second !== undefined) throw new Error(`no one ${name} in ${folder}`);
  return JSON.parse(readFileSync(join(folder, file), 'utf8')) as unknown;
}

/** One reel of the plan, as docs/reels.md ("The plan file") has it. */
interface Reel {
  /** What `npm run video -- --place` takes. */
  readonly area: string;
  /** When it goes out, on the area's own clock. */
  readonly at: string;
  readonly caption: string;
}

/** The plan, and what is said of the day beside it. */
interface Planned {
  readonly reels: readonly Reel[];
  readonly notes: readonly string[];
}

/** Two cities beside two general hashtags; three where only one of those is true. */
const CITIES = 3;

/** The day's record, or null when the site has none: nothing was closed that day. */
async function fileOf(day: string): Promise<unknown> {
  try {
    return await dayFile(day);
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    if (cause instanceof Error && cause.message.endsWith('is not there')) return null;
    throw error;
  }
}

async function plan(day: string, now: number): Promise<Planned> {
  if (!isTold(day, now)) throw new Error(`${day} is not over yet: plan it after noon Pacific`);
  const file = await fileOf(day);
  if (file === null) return { reels: [], notes: ['the site has no record of that day'] };
  const record = readDay(file);
  if (record.runs.length === 0) return { reels: [], notes: ['no school was closed or late'] };
  const site = await readSite(CACHE);
  if (!sameStamp(record.directory, site.stamp)) {
    throw new Error(`the record of ${day} is for another edition of the school directory`);
  }
  const { states: shapes } = geo('us-states') as { states: Shape[] };
  const spot = (school: number): { lon: number; lat: number } => ({
    lon: site.lngLat[school * 2] ?? 0,
    lat: site.lngLat[school * 2 + 1] ?? 0,
  });
  const inState = new Map<number, string | null>();
  const schools: Schools = {
    zoneOf: (school) => site.zoneOf(school),
    districtOf: (school) => site.district[school] ?? -1,
    stateOf: (school) => {
      let state = inState.get(school);
      if (state === undefined) {
        const { lon, lat } = spot(school);
        state = stateOf(site.ids[school] ?? '', lon, lat, shapes);
        inState.set(school, state);
      }
      return state;
    },
  };
  const reasons = reasonsOf(file);
  const { reels, states, refused } = choose(
    (place) => told(record, schools, place),
    reasons,
    schools,
  );
  const cities = citiesOf(geo('us-names'), (lon, lat) => stateOf('', lon, lat, shapes));

  const townsIn = async (hit: Hit, state: string): Promise<Named[]> => {
    // Where the schools the video is about are: the late ones only on a mostly late day.
    const lit = [...hit.told.lit].filter(([, status]) => status === hit.told.lead);
    const rows = await readRows(
      CACHE,
      site.stamp,
      lit.map(([school]) => school),
    );
    const students = lit.map(([school], i): Row => ({
      ...spot(school),
      town: rows[i]?.town ?? null,
      students: rows[i]?.students ?? 0,
    }));
    const all = site.ids.map((_, school) => school).filter((s) => schools.stateOf(s) === state);
    return townsOf(students, { state, cities, all: all.map(spot), most: CITIES });
  };

  const written: Reel[] = [];
  const notes = states.slice(0, 5).map(({ told: { place, closed, late } }) => {
    return `${place.name}: ${numberText(closed)} closed, ${numberText(late)} late`;
  });
  notes.push(...refused.map(({ area, why }) => `no reel of ${area}: ${why}`));
  for (const hit of reels) {
    const { place, lead, clock, lit } = hit.told;
    const at = outAt(day, clock, now);
    if (at === null) {
      notes.push(`no reel of ${place.slug}: the morning after is over`);
      continue;
    }
    const [only, another] = [...place.states];
    const alone = only !== undefined && another === undefined;
    const count = (some: ReadonlySet<number>): number =>
      [...lit.keys()].filter((school) => some.has(school)).length;
    const tags = tagsOf({
      states: hardest(hit, states),
      cities: alone ? await townsIn(hit, only) : [],
      lead,
      day,
      warm: count(reasons.warm) > count(reasons.winter),
    });
    written.push({ area: place.slug, at, caption: captionOf(sentences(hit.told, day), tags) });
  }
  return { reels: written, notes };
}

const USAGE = `npm run reels -- --day YYYY-MM-DD --plan FILE.json
  [--now 2026-12-16T03:00:00-05:00 (plan as if it were then, to look at a past day)]`;

async function main(): Promise<void> {
  const { values: args } = parseArgs({
    options: {
      day: { type: 'string' },
      plan: { type: 'string' },
      now: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
  });
  if (args.help || args.day === undefined || !isDay(args.day) || args.plan === undefined) {
    process.stdout.write(`${USAGE}\n`);
    process.exitCode = args.help ? 0 : 1;
    return;
  }
  const now = args.now === undefined ? Date.now() : Date.parse(args.now);
  if (Number.isNaN(now)) throw new Error('--now is a time like 2026-12-16T03:00:00-05:00');
  const { reels, notes } = await plan(args.day, now);
  writeFileSync(args.plan, `${JSON.stringify({ day: args.day, reels }, null, 2)}\n`);
  for (const note of notes) process.stdout.write(`${note}\n`);
  for (const { area, at, caption } of reels) {
    process.stdout.write(`\n${area}, out ${at}\n${caption}\n`);
  }
  if (reels.length === 0) process.stdout.write(`no reel for ${args.day}\n`);
}

try {
  await main();
} catch (error) {
  for (let at: unknown = error; at instanceof Error; at = at.cause) {
    process.stderr.write(`${at.message}\n`);
  }
  process.exitCode = 1;
}

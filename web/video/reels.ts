/**
 * Plans the reels of a day schools closed: `npm run reels -- --day 2026-12-15 --plan plan.json`.
 *
 * Reads the site's public files, picks which areas get a reel (area.ts), when it goes out
 * (when.ts) and what is written under it (caption.ts, towns.ts), and writes that as JSON. It draws
 * nothing and posts nothing. docs/reels.md has the whole run.
 */
import { writeFileSync } from 'node:fs';
import process from 'node:process';
import { parseArgs } from 'node:util';

import { choose, hardest } from './area.ts';
import type { Hit } from './area.ts';
import { captionOf, sentences, tagsOf } from './caption.ts';
import { CACHE, mapNames, openDay } from './open.ts';
import type { Opened } from './open.ts';
import { stateOf } from './place.ts';
import { isDay } from './record.ts';
import { readRows } from './rows.ts';
import { Missing } from './site.ts';
import { citiesOf, townsOf } from './towns.ts';
import type { Named, Row } from './towns.ts';
import { isTold, outAt } from './when.ts';
import { numberText } from './words.ts';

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

/** The day, or null when the site has no record of it: nothing was closed that day. */
async function opened(day: string): Promise<Opened | null> {
  try {
    return await openDay(day);
  } catch (error) {
    if (error instanceof Error && error.cause instanceof Missing) return null;
    throw error;
  }
}

async function plan(name: string, now: number): Promise<Planned> {
  const read = await opened(name);
  if (read === null) return { reels: [], notes: ['the site has no record of that day'] };
  const { day, site, shapes } = read;
  if (!isTold(day.record)) {
    throw new Error(`the record of ${name} can still change: plan it after 6:30 PM ET that day`);
  }
  const { reels, states, refused } = choose(day, (school) => site.district[school] ?? -1);
  if (states.length === 0) return { reels: [], notes: ['no school was closed or late'] };
  const cities = citiesOf(mapNames(), (lon, lat) => stateOf('', lon, lat, shapes));

  const townsIn = async (hit: Hit, state: string): Promise<Named[]> => {
    // Where the schools the video is about are: the late ones only on a mostly late day.
    const lit = [...hit.told.lit].filter(([, status]) => status === hit.told.story.lead);
    const rows = await readRows(
      CACHE,
      site.stamp,
      lit.map(([school]) => school),
    );
    const students = lit.map(([school], i): Row => ({
      ...day.at(school),
      town: rows[i]?.town ?? null,
      students: rows[i]?.students ?? 0,
    }));
    const all = site.ids.map((_, school) => school).filter((s) => day.stateOf(s) === state);
    return townsOf(students, {
      state,
      cities,
      all: all.map((school) => day.at(school)),
      most: CITIES,
    });
  };

  const written: Reel[] = [];
  const notes = states.slice(0, 5).map(({ told: { place, story } }) => {
    return `${place.name}: ${numberText(story.closed)} closed, ${numberText(story.late)} late`;
  });
  notes.push(...refused.map(({ area, why }) => `no reel of ${area}: ${why}`));
  for (const hit of reels) {
    const { place, story, clock, warm } = hit.told;
    const at = outAt(name, clock, now);
    if (at === null) {
      notes.push(`no reel of ${place.slug}: the morning after is over`);
      continue;
    }
    const [only, another] = [...place.states];
    const alone = only !== undefined && another === undefined;
    const tags = tagsOf({
      states: hardest(hit, states),
      cities: alone ? await townsIn(hit, only) : [],
      lead: story.lead,
      day: name,
      warm,
    });
    written.push({ area: place.slug, at, caption: captionOf(sentences(hit.told, name), tags) });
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

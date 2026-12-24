/**
 * The plan of a day schools closed: which areas get a reel (area.ts) and what is written under it
 * (caption.ts, towns.ts), from the site's public files. It draws nothing and posts nothing; the
 * evening's run (reels.ts) goes on from it.
 */
import { choose, hardest } from './area.ts';
import type { Hit } from './area.ts';
import { captionOf, sentences, tagsOf } from './caption.ts';
import { CACHE, mapNames, openDay } from './open.ts';
import type { Opened } from './open.ts';
import { stateOf } from './place.ts';
import { readRows } from './rows.ts';
import { Missing, wasQuiet } from './site.ts';
import { citiesOf, townsOf } from './towns.ts';
import type { Named, Row } from './towns.ts';
import { isTold } from './when.ts';
import { numberText } from './words.ts';

/** One reel of the plan. */
export interface Planned {
  /** What `npm run video -- --place` takes. */
  readonly area: string;
  /** "Michigan". */
  readonly name: string;
  /** The time zone it goes out on. */
  readonly clock: string;
  readonly caption: string;
  /** What the caption says, and the last picture has to. */
  readonly closed: number;
  readonly late: number;
}

export interface DayPlan {
  readonly day: string;
  readonly reels: readonly Planned[];
  /** What a person is told of the day beside it. */
  readonly notes: readonly string[];
}

/** Two cities beside two general hashtags; three where only one of those is true. */
const CITIES = 3;

const TOO_SOON = 'can still change: plan it after 6:30 PM ET that day';

/** The day, or null when the site says that nothing was closed or late on it. */
export async function opened(
  day: string,
  { open, quiet }: { open: typeof openDay; quiet: typeof wasQuiet } = {
    open: openDay,
    quiet: wasQuiet,
  },
): Promise<Opened | null> {
  try {
    return await open(day);
  } catch (error) {
    if (!(error instanceof Error && error.cause instanceof Missing)) throw error;
    if (await quiet(day, (written) => isTold({ day, written }))) return null;
    throw new Error(
      `the site has no record of ${day}, and does not say yet that no school closed. Is it the ` +
        `right day? One that is not over ${TOO_SOON}. Else try again in a few minutes`,
      { cause: error },
    );
  }
}

/** The plan of the day `name`. Throws while its record can still change. */
export async function planDay(name: string): Promise<DayPlan> {
  const read = await opened(name);
  if (read === null) return { day: name, reels: [], notes: ['no school was closed or late'] };
  const { day, site, shapes } = read;
  if (!isTold(day.record)) {
    throw new Error(`the record of ${name} ${TOO_SOON}`);
  }
  const { reels, states, refused } = choose(day, (school) => site.district[school] ?? -1);
  if (states.length === 0) return { day: name, reels: [], notes: ['no school was closed or late'] };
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

  const written: Planned[] = [];
  const notes = states.slice(0, 5).map(({ told: { place, story } }) => {
    return `${place.name}: ${numberText(story.closed)} closed, ${numberText(story.late)} late`;
  });
  notes.push(...refused.map(({ area, why }) => `no reel of ${area}: ${why}`));
  for (const hit of reels) {
    const { place, story, clock, warm } = hit.told;
    const [only, another] = [...place.states];
    const alone = only !== undefined && another === undefined;
    const tags = tagsOf({
      states: hardest(hit, states),
      cities: alone ? await townsIn(hit, only) : [],
      lead: story.lead,
      day: name,
      warm,
    });
    written.push({
      area: place.slug,
      name: place.name,
      clock,
      caption: captionOf(sentences(hit.told, name), tags),
      closed: story.closed,
      late: story.late,
    });
  }
  return { day: name, reels: written, notes };
}

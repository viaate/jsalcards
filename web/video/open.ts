/** A day from the site's public files and the map's own, as the video and the plan both read it. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { US_NAMES_FILE, US_STATES_FILE } from '../src/map/basemap/us-geo.ts';
import { dayIn } from './day.ts';
import type { Day } from './day.ts';
import type { Shape } from './place.ts';
import { readDay, sameStamp } from './record.ts';
import { Unread, dayFile, readSite } from './site.ts';
import type { Site } from './site.ts';

const here = import.meta.dirname;

/** Where the directory's files are kept between runs. */
export const CACHE = join(here, 'out/cache');

/** A file the map carries. */
const mapFile = (file: string): unknown =>
  JSON.parse(readFileSync(join(here, '../public', file), 'utf8')) as unknown;

/** The cities the map names (towns.ts citiesOf). */
export const mapNames = (): unknown => mapFile(US_NAMES_FILE);

export interface Opened {
  readonly day: Day;
  readonly site: Site;
  /** The states' shapes the map itself carries. */
  readonly shapes: readonly Shape[];
}

/** Above this share of a day's schools without a time zone, the day's numbers would be too low. */
const UNKNOWN = 0.01;

/**
 * Stops where the site does not say what clock the schools of `runs` keep. Such a school is lit on no
 * map and in no video, which is right for one and hides a whole storm when the file is empty.
 */
export function holdZones(
  runs: readonly { readonly school: number }[],
  { zoneOf }: Pick<Site, 'zoneOf'>,
): void {
  const unknown = runs.filter(({ school }) => zoneOf(school) === null).length;
  if (unknown <= UNKNOWN * runs.length) return;
  throw new Unread(
    `the time zones of ${String(unknown)} of the day's ${String(runs.length)} schools are not known, ` +
      'so every number would be too low: predictions/latest.json does not name them. Try again ' +
      'later, and tell the owner if it stays so',
  );
}

/** `name` (a day) from the site's public record, read once however many places it is told in. */
export async function openDay(name: string): Promise<Opened> {
  const [site, file] = await Promise.all([readSite(CACHE), dayFile(name)]);
  const record = readDay(file);
  if (!sameStamp(record.directory, site.stamp)) {
    throw new Unread(
      `the record of ${name} is for another edition of the school directory: try again later ` +
        '(the site writes its last 30 days again after a new edition)',
    );
  }
  holdZones(record.runs, site);
  const { states: shapes } = mapFile(US_STATES_FILE) as { states: Shape[] };
  return { day: dayIn(record, site, shapes), site, shapes };
}

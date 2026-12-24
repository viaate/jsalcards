/** A day from the site's public files and the map's own, as the video and the plan both read it. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { US_NAMES_FILE, US_STATES_FILE } from '../src/map/basemap/us-geo.ts';
import { dayIn } from './day.ts';
import type { Day } from './day.ts';
import type { Shape } from './place.ts';
import { readDay, sameStamp } from './record.ts';
import { dayFile, readSite } from './site.ts';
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

/** `name` (a day) from the site's public record, read once however many places it is told in. */
export async function openDay(name: string): Promise<Opened> {
  const [site, file] = await Promise.all([readSite(CACHE), dayFile(name)]);
  const record = readDay(file);
  if (!sameStamp(record.directory, site.stamp)) {
    throw new Error(
      `the record of ${name} is for another edition of the school directory: try again later ` +
        '(the site writes its last 30 days again after a new edition)',
    );
  }
  const { states: shapes } = mapFile(US_STATES_FILE) as { states: Shape[] };
  return { day: dayIn(record, site, shapes), site, shapes };
}

/**
 * The schools that closed on one real day, for the end of a spoken video: its map lights those and
 * no others in the color of a closed school. They are the storm videos' own closings of that day
 * (day.ts `tell` over the whole country), so both say the same number.
 */
import { openDay } from './open.ts';
import { placeOf } from './place.ts';
import { CLOSED } from './record.ts';

/** The day the end shows: the busiest of the winter so far, and how many schools closed on it. */
export const STORM = { day: '2026-12-15', closed: 928 } as const;

/** Longitude and latitude in turn of every school that closed on STORM's day, the first to close first. */
export async function stormClosings(): Promise<number[]> {
  const { day } = await openDay(STORM.day);
  const told = day.tell(placeOf('us'));
  if (told === null) throw new Error(`nothing closed on ${STORM.day}`);
  const { changes, schools, closed } = told.story;
  const on = new Set<number>();
  for (const { school, status } of changes) {
    // Late first and closed later: it closed when it closed.
    if (status === CLOSED) on.add(school);
    else on.delete(school);
  }
  if (on.size !== STORM.closed || closed !== STORM.closed) {
    throw new Error(
      `the record of ${STORM.day} has ${String(on.size)} schools closed, not ${String(STORM.closed)}`,
    );
  }
  return [...on].flatMap((school) => {
    const { lon, lat } = schools[school] ?? { lon: 0, lat: 0 };
    return [lon, lat];
  });
}

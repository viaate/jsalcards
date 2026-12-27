/**
 * The scene of a real day and place, from the site's public files, with the names a story may
 * use: the states, the regions and the cities the map itself names.
 */
import { STATES } from '../src/search/states.ts';
import type { Told } from './day.ts';
import { mapNames, openDay } from './open.ts';
import type { Opened } from './open.ts';
import { REGIONS, placeOf, stateOf } from './place.ts';
import type { Shape } from './place.ts';
import type { Parts } from './script-check.ts';
import type { PlaceName } from './script-read.ts';
import type { Part, Scene, Where } from './script-scene.ts';
import { oneByOne } from './story.ts';
import type { School } from './story.ts';
import { citiesOf, nearest } from './towns.ts';
import type { City } from './towns.ts';
import { isTold } from './when.ts';
import { clockLetters } from './words.ts';

const nameOf = (code: string): string => STATES.find(([state]) => state === code)?.[1] ?? code;

/** How far a place is into the shape around it, 0 to 1 from the west and from the south. */
function within(shape: Shape | undefined, { lon, lat }: School): { east: number; north: number } {
  const all = shape?.rings.flat() ?? [];
  const share = (value: number, odd: number): number => {
    const side = all.filter((_, i) => i % 2 === odd);
    // Not Math.min(...side): a state's shape has thousands of corners.
    const low = side.reduce((a, b) => Math.min(a, b), Infinity);
    const high = side.reduce((a, b) => Math.max(a, b), -Infinity);
    return side.length === 0 ? 0.5 : (value - low) / (high - low);
  };
  return { east: share(lon, 0), north: share(lat, 1) };
}

export interface ToldScene {
  readonly scene: Scene;
  readonly names: readonly PlaceName[];
  readonly parts: Parts;
  /** Whether the day's record is whole: until then its numbers can still change. */
  readonly whole: boolean;
}

/** `day` in the place `asked` names, as its video tells it. */
export async function readScene(day: string, asked: string): Promise<ToldScene> {
  const place = placeOf(asked);
  const opened = await openDay(day);
  const told = opened.day.tell(place);
  if (told === null) throw new Error(`no school in ${place.name} was closed or late on ${day}`);
  return toldScene(opened, told);
}

/** `told` of an opened day, with the cities the map names. */
export function toldScene(opened: Opened, told: Told): ToldScene {
  const cities = citiesOf(mapNames(), (lon, lat) => stateOf('', lon, lat, opened.shapes));
  return sceneOf(opened, told, cities);
}

export function sceneOf(
  { day, shapes }: Pick<Opened, 'day' | 'shapes'>,
  { place, story, clock }: Told,
  cities: readonly City[],
): ToldScene {
  const spotOf = ({ lon, lat }: School): string => `${String(lon)} ${String(lat)}`;
  // The story numbers its schools anew, so their states are found by where they stand.
  const states = new Map(
    day.record.runs.map(({ school }) => [spotOf(day.at(school)), day.stateOf(school)]),
  );
  const where = story.schools.map((spot): Where => {
    const state = states.get(spotOf(spot)) ?? '';
    const city = nearest(cities, spot.lon, spot.lat);
    const shape = shapes.find(({ name }) => name === nameOf(state));
    return {
      state,
      city: city === null ? null : `${city.name}, ${city.state}`,
      ...within(shape, spot),
    };
  });
  // The lights as the picture has them, one by one: a count is what is seen, not what was known.
  const { changes, lead, start, end } = oneByOne(story);
  return {
    scene: {
      day: day.record.day,
      name: place.name,
      states: place.states,
      letters: clockLetters(clock),
      changes,
      where,
      lead,
      start,
      end,
    },
    ...namesOf(place.states, where, cities),
    whole: isTold(day.record),
  };
}

/** The names a story of `states` may use, the likeliest meaning of each first, and their parts. */
export function namesOf(
  states: ReadonlySet<string>,
  where: readonly Where[],
  cities: readonly { readonly name: string; readonly state: string }[],
): { names: PlaceName[]; parts: Map<string, Part> } {
  const parts = new Map<string, Part>();
  const names: PlaceName[] = [];
  const add = (key: string, part: Part | null, ...called: string[]): void => {
    if (part !== null) parts.set(key, part);
    for (const name of called) names.push({ name, key });
  };
  for (const [code, name] of STATES) {
    const part = states.has(code) ? { states: new Set([code]) } : null;
    const called = code === 'DC' ? ['Washington, D.C.', 'D.C.'] : [`${name} State`, name];
    add(`state ${code}`, part, ...called);
  }
  for (const [slug, region] of Object.entries(REGIONS)) {
    const inside = region.states.every((state) => states.has(state));
    const part = inside ? { states: new Set(region.states) } : null;
    add(`region ${slug}`, part, region.name.replace(/^The /, ''));
  }
  // Of two cities with one name, the one with the most schools of this story.
  const lit = new Map<string, number>();
  for (const { city } of where) if (city !== null) lit.set(city, (lit.get(city) ?? 0) + 1);
  const inStory = ({ name, state }: { name: string; state: string }): number =>
    lit.get(`${name}, ${state}`) ?? 0;
  for (const city of cities.toSorted((a, b) => inStory(b) - inStory(a))) {
    const key = `${city.name}, ${city.state}`;
    const part = inStory(city) > 0 || states.has(city.state) ? { city: key } : null;
    const called = city.name === 'New York' ? ['New York City'] : [city.name];
    if (!called.includes('Washington')) add(key, part, ...called);
  }
  return { names, parts };
}

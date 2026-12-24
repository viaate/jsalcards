/** The stories that are acted out on the map, by their keys in stories.json. */
import { HOME, bobcat } from './bobcat.ts';
import { chickens } from './chickens.ts';
import type { Play, Set as Stand } from './play.ts';

export const PLAYS: Readonly<Record<string, (set: Stand) => Play>> = {
  'chickens-philadelphia-pa-2008': chickens,
  'bobcat-housecat-scranton-pa-2021': bobcat,
};

/** Where a play needs the ground free: no building of the map stands this near. */
export const PLAYS_CLEAR: Readonly<
  Record<string, readonly { readonly lon: number; readonly lat: number; readonly meters: number }[]>
> = {
  'chickens-philadelphia-pa-2008': [{ lon: -75.074, lat: 40.0908, meters: 260 }],
  'bobcat-housecat-scranton-pa-2021': [{ ...HOME, meters: 75 }],
};

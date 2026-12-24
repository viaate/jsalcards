/** The stories that are acted out on the map, by their keys in stories.json. */
import { chickens } from './chickens.ts';
import type { Play, Set as Stand } from './play.ts';

export const PLAYS: Readonly<Record<string, (set: Stand) => Play>> = {
  'chickens-philadelphia-pa-2008': chickens,
};

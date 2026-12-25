/** The stories told as "In this town", by their keys in stories.json. */
import { bobcat } from './town-bobcat.ts';
import { chickens } from './town-chickens.ts';
import { sunny } from './town-sunny.ts';
import type { TownPlay, TownSet } from './town-play.ts';

export const TOWN_PLAYS: Readonly<Record<string, (set: TownSet) => TownPlay>> = {
  'bobcat-housecat-scranton-pa-2021': bobcat,
  'chickens-philadelphia-pa-2008': chickens,
  'sunshine-bellingham-wa-2013': sunny,
};

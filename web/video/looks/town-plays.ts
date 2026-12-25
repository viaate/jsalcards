/** The stories told as "In this town", by their keys in stories.json. */
import { bears } from './town-bears.ts';
import { bobcat } from './town-bobcat.ts';
import { chickens } from './town-chickens.ts';
import { cookies } from './town-cookies.ts';
import { jelly } from './town-jelly.ts';
import { lion } from './town-lion.ts';
import { olympics } from './town-olympics.ts';
import { quake } from './town-quake.ts';
import { sink } from './town-sink.ts';
import { snowman } from './town-snowman.ts';
import { sunny } from './town-sunny.ts';
import type { TownPlay, TownSet } from './town-play.ts';

export const TOWN_PLAYS: Readonly<Record<string, (set: TownSet) => TownPlay>> = {
  'bobcat-housecat-scranton-pa-2021': bobcat,
  'sunshine-bellingham-wa-2013': sunny,
  'cookie-bribe-duluth-mn-2024': cookies,
  'bears-bridger-mt-2026': bears,
  'sink-left-running-mukwonago-wi-2025': sink,
  'mountain-lion-pescadero-ca-2022': lion,
  'earthquake-prediction-new-madrid-mo-1990': quake,
  'olympics-lake-placid-ny-1980': olympics,
  'bus-fuel-turned-to-gel-trumbull-ct-2026': jelly,
  'build-a-snowman-jefferson-county-wv-2020': snowman,
  'chickens-philadelphia-pa-2008': chickens,
};

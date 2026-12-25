/**
 * Which places of a day are worth a video: none on a quiet day, two at most, each of one state, a
 * region or the country. docs/reels.md, "Which reels a day gets", has the real days the numbers
 * here come from.
 */
import type { Day, Told } from './day.ts';
import { PLACES, placeOf } from './place.ts';
import type { Place } from './place.ts';
import { builds } from './story.ts';

/** A late start is a smaller day than a closing: this many count as one closed school. */
export const LATES = 4;
/** The smallest state worth a reel: 100 schools closed, or 400 late. */
export const BAR = 100;
/** With no state that big, a region holds a reel of its own from twice as much. */
export const WIDE_BAR = 2 * BAR;
/** A region must hold this much of the whole country's day to be what the day was about. */
const HELD = 0.8;
/** From this many states over the bar, none with a third of the day, the day is not one state's. */
const SPREAD = 3;
/** Fewer districts than this is not weather over a state: a power cut or a threat closes one. */
const DISTRICTS = 5;
/** Above this share of schools shut for something else than weather, the rest likely were too. */
const OTHER = 0.1;
export const MOST = 2;
/** Above this share of closings that turned into late starts, the number would be false by noon. */
const TURNED = 0.1;
const NOON = 12 * 60;

const STATES = PLACES.filter(({ states }) => states.size === 1);
const US = placeOf('us');
/** Every region, the smallest first. */
const REGIONS = PLACES.filter((place) => place.states.size > 1 && place.slug !== US.slug).sort(
  (a, b) => a.states.size - b.states.size,
);

/** A school's public district, or -1. */
type DistrictOf = (school: number) => number;

/** Why a place gets no reel although it is big enough, or null. */
export function wrong({ story, lit, others, turned }: Told, districtOf: DistrictOf): string | null {
  if (story.end > NOON) return 'its schools were only shown closed after noon';
  if (others > OTHER * (lit.size + others)) {
    return 'too many of its schools closed for something else than weather';
  }
  if (turned > TURNED * story.closed) return 'many of its closings turned into late starts';
  const districts = new Set([...lit.keys()].map(districtOf));
  districts.delete(-1);
  if (districts.size < DISTRICTS) return 'only a few districts closed';
  if (!builds(story)) return 'its schools all came on in one minute, so a video would stand still';
  return null;
}

export interface Hit {
  readonly told: Told;
  /** How hard it was hit: its closed schools, and a quarter of its late ones. */
  readonly weight: number;
}

export interface Choice {
  readonly reels: readonly Hit[];
  /** Every state with a school closed or late, the hardest hit first. */
  readonly states: readonly Hit[];
  /** Places big enough that still get none, and why. */
  readonly refused: readonly { readonly area: string; readonly why: string }[];
}

/** The reels of `day`. */
export function choose(day: Pick<Day, 'tell'>, districtOf: DistrictOf): Choice {
  const refused: { area: string; why: string }[] = [];
  const weigh = (place: Place): Hit | null => {
    const told = day.tell(place);
    return told === null ? null : { told, weight: told.story.closed + told.story.late / LATES };
  };
  const good = (pick: Hit): boolean => {
    const why = wrong(pick.told, districtOf);
    if (why !== null) refused.push({ area: pick.told.place.slug, why });
    return why === null;
  };
  const states = STATES.map(weigh)
    .filter((pick) => pick !== null)
    .sort((a, b) => b.weight - a.weight || (a.told.place.slug < b.told.place.slug ? -1 : 1));
  const big = states.filter(({ weight }) => weight >= BAR);
  const over = big.filter(good);
  const whole = states.reduce((sum, { weight }) => sum + weight, 0);

  /** The smallest region that holds nearly all of the day. */
  const region = (): Hit | null =>
    REGIONS.map(weigh).find((pick) => pick !== null && pick.weight >= HELD * whole) ?? null;

  const first = over[0];
  let reels: Hit[] = over.slice(0, MOST);
  if (big.length === 0) {
    // No state was hit hard: only neighbors that were hit together make a reel.
    const wide = region();
    if (wide !== null && wide.weight >= WIDE_BAR && good(wide)) reels = [wide];
  } else if (first !== undefined && over.length >= SPREAD && first.weight < whole / SPREAD) {
    const wide = region() ?? weigh(US);
    if (wide !== null && good(wide)) reels = [wide, first];
  }
  return { reels, states, refused };
}

/** How many states a reel of more than one names, and the share of it each must hold. */
const STATES_NAMED = 3;
const STATE_SHARE = 0.1;

/** The states a reel's hashtags name, by postal code: its own, or the hardest hit in it. */
export function hardest(hit: Hit, states: readonly Hit[]): string[] {
  const { place } = hit.told;
  if (place.states.size === 1) return [...place.states];
  return states
    .filter(({ weight }) => weight >= STATE_SHARE * hit.weight)
    .flatMap(({ told }) => [...told.place.states])
    .filter((code) => place.states.has(code))
    .slice(0, STATES_NAMED);
}

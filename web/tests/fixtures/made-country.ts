/**
 * A made-up country for the tests and pictures of /snow-day-chance/: two districts with invented
 * names in each of the 48 connected states and Washington, DC, and one private school in Kansas,
 * with a chance for each state and day. No district, school, storm or number here is a real one.
 */
import { STATES } from '../../src/search/states.ts';
import { stateOfId } from '../../src/text/school-names.ts';
import { madeInputs } from './made-up.ts';
import type { MadeRow, World } from './made-up.ts';
import type { RawInputs } from '../../src/pages/build.ts';

const FIRST = ['Linden', 'Fern', 'Alder', 'Birch', 'Cedar', 'Dogwood', 'Elm'];
const SECOND = ['Creek', 'Hollow', 'Valley', 'Ridge', 'Falls', 'Grove', 'Bend', 'Meadow', 'Point'];

const FIPS: ReadonlyMap<string, string> = new Map(
  Array.from({ length: 60 }, (_, n) => String(n).padStart(2, '0')).flatMap((fips) => {
    const state = stateOfId(`${fips}00001`);
    return state === null ? [] : [[state, fips]];
  }),
);

/** The states of the map, in the order of STATES. */
export const MAP_STATES: readonly string[] = STATES.map(([code]) => code).filter((code) =>
  FIPS.has(code),
);

const districts = MAP_STATES.flatMap((state, i) =>
  [0, 1].map((n) => ({
    state,
    id: `${FIPS.get(state) ?? ''}0000${String(n + 1)}`,
    name: `${FIRST[(i + 3 * n) % 7] ?? ''} ${SECOND[(i + 4 * n) % 9] ?? ''}`,
  })),
);

export const COUNTRY: World = {
  districts: districts.map(({ id, name }) => ({ id, name })),
  schools: [
    ...districts.map(({ state, name }, district) => ({ name: `${name} High`, district, state })),
    { name: 'Elm Hill Academy', district: null, state: 'KS' },
  ],
};

/** The position of a state's first school; its district's is the same. */
export function firstOf(state: string): number {
  const at = districts.findIndex((district) => district.state === state);
  if (at < 0) throw new Error(`no made-up district in ${state}`);
  return at;
}

export interface CountryDay {
  /** Each state's highest chance, in percent, for each day of the file; 1 for the others. */
  readonly over?: Readonly<Record<string, readonly number[]>>;
  /** The states the chances file has no chance for. */
  readonly without?: readonly string[];
  /** What is posted, by day. */
  readonly posted?: Readonly<Record<string, readonly MadeRow[]>>;
  /** The chances file's age in minutes; null for a build without one. */
  readonly age?: number | null;
  /** The closings file's age in minutes; null for a build without one. */
  readonly closingsAge?: number | null;
}

const DAY_MS = 86_400_000;

/** The build at `at`, its file for that day in the east and the next. */
export function countryAt(at: string, country: CountryDay = {}): RawInputs {
  const { over = {}, without = [], posted = {}, age = 10, closingsAge = 10 } = country;
  const inputs = madeInputs(COUNTRY, at, posted, { zone: () => 'America/New_York' });
  const stamp = (minutes: number): string =>
    new Date(Date.parse(at) - minutes * 60_000).toISOString().replace('.000', '');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(
    new Date(at),
  );
  const next = new Date(Date.parse(today) + DAY_MS).toISOString().slice(0, 10);
  const chances = (percents: readonly number[], share: number): unknown[] =>
    [0, 1].map((i) => ({
      state: 'forecast',
      p_no_school: Math.max(0.01, ((percents[i] ?? 1) * share) / 100),
      p_delay: 0.1,
      reasons: [],
    }));
  const predictions = inputs.predictions as Record<string, unknown> & {
    districts: readonly { readonly district: number }[];
  };
  return {
    ...inputs,
    closings:
      closingsAge === null
        ? null
        : { ...(inputs.closings as object), generated_at: stamp(closingsAge) },
    predictions:
      age === null
        ? null
        : {
            ...predictions,
            generated_at: stamp(age),
            days: [today, next],
            districts: predictions.districts.flatMap((district) => {
              const state = districts[district.district]?.state ?? '';
              if (without.includes(state)) return [];
              // The second district of a state has half its first one's chance.
              const share = district.district % 2 === 0 ? 1 : 0.5;
              return [{ ...district, days: chances(over[state] ?? [], share) }];
            }),
            zones: ['America/New_York'],
            outlooks: chances([], 1),
          },
  };
}

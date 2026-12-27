/**
 * The places a video can be made of: the country, a region or one state, and which schools
 * are in each.
 *
 * A public school's NCES id starts with its state's FIPS code. A private school's names no
 * state, so it is placed by where it stands (the map's own state shapes).
 */
import { STATES } from '../src/search/states.ts';

/** NCES ids start with these: the state FIPS codes of the lower 48 and DC, by postal code. */
const FIPS: Readonly<Record<string, string>> = {
  '01': 'AL', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', '10': 'DE',
  '11': 'DC', '12': 'FL', '13': 'GA', '16': 'ID', '17': 'IL', '18': 'IN', '19': 'IA',
  '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME', '24': 'MD', '25': 'MA', '26': 'MI',
  '27': 'MN', '28': 'MS', '29': 'MO', '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH',
  '34': 'NJ', '35': 'NM', '36': 'NY', '37': 'NC', '38': 'ND', '39': 'OH', '40': 'OK',
  '41': 'OR', '42': 'PA', '44': 'RI', '45': 'SC', '46': 'SD', '47': 'TN', '48': 'TX',
  '49': 'UT', '50': 'VT', '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI', '56': 'WY',
}; // prettier-ignore

const LOWER_48 = new Set(Object.values(FIPS));

/**
 * The regions a video can name: what it says, and the states in it. Its number counts whole
 * states, so only a name that means whole states is here: never Appalachia, which is all of West
 * Virginia and a part of twelve more.
 */
export const REGIONS: Readonly<Record<string, { name: string; states: readonly string[] }>> = {
  midwest: {
    name: 'The Midwest',
    states: ['OH', 'IN', 'IL', 'MI', 'WI', 'MN', 'IA', 'MO', 'ND', 'SD', 'NE', 'KS'],
  },
  'great-lakes': { name: 'The Great Lakes', states: ['MN', 'WI', 'MI', 'IL', 'IN', 'OH'] },
  'upper-midwest': { name: 'The Upper Midwest', states: ['MN', 'WI', 'IA', 'ND', 'SD'] },
  northeast: {
    name: 'The Northeast',
    states: ['ME', 'NH', 'VT', 'MA', 'RI', 'CT', 'NY', 'NJ', 'PA'],
  },
  'new-england': { name: 'New England', states: ['ME', 'NH', 'VT', 'MA', 'RI', 'CT'] },
  'mid-atlantic': { name: 'The Mid-Atlantic', states: ['NY', 'NJ', 'PA', 'DE', 'MD', 'DC', 'VA'] },
  south: {
    name: 'The South',
    states: ['TX', 'OK', 'AR', 'LA', 'MS', 'AL', 'TN', 'KY', 'GA', 'FL', 'SC', 'NC', 'VA', 'WV'],
  },
  plains: { name: 'The Plains', states: ['ND', 'SD', 'NE', 'KS', 'OK'] },
  rockies: { name: 'The Rockies', states: ['MT', 'ID', 'WY', 'CO', 'UT', 'NM'] },
  'pacific-northwest': { name: 'The Pacific Northwest', states: ['WA', 'OR', 'ID'] },
};

export interface Place {
  /** What the file is named: "us", "michigan", "great-lakes". */
  readonly slug: string;
  /** What the video says: "Michigan". */
  readonly name: string;
  /** The states in it by postal code. */
  readonly states: ReadonlySet<string>;
}

const slugOf = (name: string): string =>
  name
    .toLowerCase()
    .replaceAll(/[^a-z]+/g, '-')
    .replaceAll(/^-|-$/g, '');

/** Other words for a place that is here. */
const ALSO: Readonly<Record<string, string>> = {
  usa: 'us',
  country: 'us',
  'united-states': 'us',
  'washington-dc': 'dc',
  'washington-d-c': 'dc',
};

const NO_MAP = 'the map does not cover it';
const NO_CITY = 'a video is of a whole state or more: try new-york';
/** Places people may well ask for that no video can be of, and why. */
const NOT_HERE: Readonly<Record<string, string>> = {
  alaska: NO_MAP,
  ak: NO_MAP,
  hawaii: NO_MAP,
  hi: NO_MAP,
  nyc: NO_CITY,
  'new-york-city': NO_CITY,
  appalachia:
    'it is only a part of most of its states, and a video counts whole ones: try west-virginia or kentucky',
};

/** The place `asked` names: "us", a region's name, or a state by its name or postal code. */
export function placeOf(asked: string): Place {
  const plain = slugOf(asked).replace(/^the-/, '');
  const word = ALSO[plain] ?? plain;
  if (word === 'us') return { slug: 'us', name: 'United States', states: LOWER_48 };
  const region = REGIONS[word];
  if (region !== undefined) {
    return { slug: word, name: region.name, states: new Set(region.states) };
  }
  const state = STATES.find(
    ([code, name]) => LOWER_48.has(code) && (code.toLowerCase() === word || slugOf(name) === word),
  );
  if (state !== undefined) {
    return { slug: slugOf(state[1]), name: state[1], states: new Set([state[0]]) };
  }
  const why = NOT_HERE[word];
  if (why !== undefined) throw new Error(`no video of "${asked}": ${why}`);
  throw new Error(
    `no place named "${asked}": give us, a state (Michigan or MI) or a region ` +
      `(${Object.keys(REGIONS).join(', ')})`,
  );
}

/** Every place a video can be of: the country, each region and each state. */
export const PLACES: readonly Place[] = ['us', ...Object.keys(REGIONS), ...LOWER_48].map(placeOf);

/** A state's shape: its name and its rings, longitude and latitude in turn. */
export interface Shape {
  readonly name: string;
  readonly rings: readonly (readonly number[])[];
}

/** Whether a place is inside a ring of a shape. */
export function within(ring: readonly number[], lon: number, lat: number): boolean {
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const xi = ring[i] ?? 0;
    const yi = ring[i + 1] ?? 0;
    const xj = ring[j] ?? 0;
    const yj = ring[j + 1] ?? 0;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** How far off its state's simplified shape a school on the coast may stand, in degrees. */
const OFFSHORE = 0.3;

/** The state a place is in: the shape around it, else the one with a corner close by. */
function shapeAt(lon: number, lat: number, shapes: readonly Shape[]): string | null {
  const around = shapes.find(
    ({ rings }) => rings.filter((r) => within(r, lon, lat)).length % 2 > 0,
  );
  if (around !== undefined) return around.name;
  let near: string | null = null;
  let least = OFFSHORE;
  for (const { name, rings } of shapes) {
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i += 2) {
        const off = Math.hypot((ring[i] ?? 0) - lon, (ring[i + 1] ?? 0) - lat);
        if (off < least) [near, least] = [name, off];
      }
    }
  }
  return near;
}

/**
 * The postal code of the state a school is in, or null outside the map: by its NCES id, else by
 * where it stands (a private school's names no state, nor does a Bureau of Indian Education
 * school's, which starts with 59).
 */
export function stateOf(
  id: string,
  lon: number,
  lat: number,
  shapes: readonly Shape[],
): string | null {
  const known = /^\d{12}$/.test(id) ? FIPS[id.slice(0, 2)] : undefined;
  if (known !== undefined) return known;
  const name = shapeAt(lon, lat, shapes);
  return STATES.find((state) => state[1] === name)?.[0] ?? null;
}

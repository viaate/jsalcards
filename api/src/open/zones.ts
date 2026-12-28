/**
 * The states the map covers: the two digits their schools' and districts' ids start with, and the
 * time zone most of the state keeps, which says what "today" is there. (15 states have two zones:
 * for an hour around midnight their other part can be a day off, which is why every day in an
 * answer carries its date.)
 */

const EASTERN = 'America/New_York';
const CENTRAL = 'America/Chicago';
const MOUNTAIN = 'America/Denver';
const PACIFIC = 'America/Los_Angeles';

const ROWS: readonly [state: string, digits: string, zone: string][] = [
  ['AL', '01', CENTRAL],
  ['AZ', '04', 'America/Phoenix'],
  ['AR', '05', CENTRAL],
  ['CA', '06', PACIFIC],
  ['CO', '08', MOUNTAIN],
  ['CT', '09', EASTERN],
  ['DE', '10', EASTERN],
  ['DC', '11', EASTERN],
  ['FL', '12', EASTERN],
  ['GA', '13', EASTERN],
  ['ID', '16', MOUNTAIN],
  ['IL', '17', CENTRAL],
  ['IN', '18', EASTERN],
  ['IA', '19', CENTRAL],
  ['KS', '20', CENTRAL],
  ['KY', '21', EASTERN],
  ['LA', '22', CENTRAL],
  ['ME', '23', EASTERN],
  ['MD', '24', EASTERN],
  ['MA', '25', EASTERN],
  ['MI', '26', EASTERN],
  ['MN', '27', CENTRAL],
  ['MS', '28', CENTRAL],
  ['MO', '29', CENTRAL],
  ['MT', '30', MOUNTAIN],
  ['NE', '31', CENTRAL],
  ['NV', '32', PACIFIC],
  ['NH', '33', EASTERN],
  ['NJ', '34', EASTERN],
  ['NM', '35', MOUNTAIN],
  ['NY', '36', EASTERN],
  ['NC', '37', EASTERN],
  ['ND', '38', CENTRAL],
  ['OH', '39', EASTERN],
  ['OK', '40', CENTRAL],
  ['OR', '41', PACIFIC],
  ['PA', '42', EASTERN],
  ['RI', '44', EASTERN],
  ['SC', '45', EASTERN],
  ['SD', '46', CENTRAL],
  ['TN', '47', CENTRAL],
  ['TX', '48', CENTRAL],
  ['UT', '49', MOUNTAIN],
  ['VT', '50', EASTERN],
  ['VA', '51', EASTERN],
  ['WA', '53', PACIFIC],
  ['WV', '54', EASTERN],
  ['WI', '55', CENTRAL],
  ['WY', '56', MOUNTAIN],
];

const ZONES = new Map(ROWS.map(([state, , zone]) => [state, zone]));
const BY_DIGITS = new Map(ROWS.map(([state, digits]) => [digits, state]));

/** Alaska, Hawaii, American Samoa, Guam, the Northern Marianas, Puerto Rico, the Virgin Islands. */
const OUTSIDE = ['AK', 'HI', 'AS', 'GU', 'MP', 'PR', 'VI'];
const OUTSIDE_DIGITS = ['02', '15', '60', '66', '69', '72', '78'];

export const STATES: readonly string[] = ROWS.map(([state]) => state);

/** Whether a state's code, or the first digits of an id, are of a place the map leaves out. */
export function isOutside(codeOrDigits: string): boolean {
  return OUTSIDE.includes(codeOrDigits) || OUTSIDE_DIGITS.includes(codeOrDigits);
}

/** The state of a public school's or a district's id; null for the Bureau of Indian Education's (59). */
export function stateOf(id: string): string | null {
  return BY_DIGITS.get(id.slice(0, 2)) ?? null;
}

/** A state's zone; Central, the middle of the country, for an id that names no state. */
export function zoneOf(state: string | null): string {
  return (state === null ? undefined : ZONES.get(state)) ?? CENTRAL;
}

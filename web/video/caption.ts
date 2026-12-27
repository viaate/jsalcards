/**
 * What is written under a reel: one or two short sentences, the site's address and at most five
 * hashtags. The numbers are the ones the video ends on (day.ts); the words are the site's own, in
 * the past tense, for a reel goes out the morning after.
 */
import { STATES } from '../src/search/states.ts';
import type { Place } from './place.ts';
import { LATE } from './record.ts';
import type { Shown } from './record.ts';
import type { Story } from './story.ts';
import type { Named } from './towns.ts';
import { dateText, numberText, weekdayText } from './words.ts';

/** Instagram and TikTok both stop at five hashtags (docs/reels.md, "The caption"). */
export const MOST_TAGS = 5;

/** Places whose bare name reads as a city, as the posts on X say them (storm.py STATES_SHOWN). */
const SHOWN: Readonly<Record<string, string>> = {
  'District of Columbia': 'Washington, D.C.',
  'New York': 'New York State',
  Washington: 'Washington State',
};

/** "in Michigan", "in the South", "across the country". */
export function whereWords({ slug, name }: Pick<Place, 'slug' | 'name'>): string {
  if (slug === 'us') return 'across the country';
  return `in ${SHOWN[name] ?? name.replace(/^The /, 'the ')}`;
}

/** "673 schools in Michigan closed for weather on Tuesday, Dec 15. Another 55 opened late." */
export function sentences(
  { place, story }: { place: Place; story: Pick<Story, 'closed' | 'late' | 'lead'> },
  day: string,
): string {
  const lateLeads = story.lead === LATE;
  const [first, second] = lateLeads ? [story.late, story.closed] : [story.closed, story.late];
  const did = (late: boolean): string => (late ? 'opened late' : 'closed');
  const said =
    `${numberText(first)} ${first === 1 ? 'school' : 'schools'} ${whereWords(place)} ` +
    `${did(lateLeads)} for weather on ${weekdayText(day)}, ${dateText(day)}.`;
  if (second === 0) return said;
  const more = second === 1 ? 'One more' : `Another ${numberText(second)}`;
  return `${said} ${more} ${did(!lateLeads)}.`;
}

/** States whose bare name reads as a city or a country (storm.py STATE_TAGS). */
const STATE_TAGS: Readonly<Record<string, string>> = {
  DC: '#WashingtonDC',
  GA: '#GeorgiaUSA',
  NY: '#NewYorkState',
  WA: '#WashingtonState',
};

/** Cities whose bare name is also a word, a name or a better known place (storm.py TWIN_CITIES). */
export const TWIN_CITIES: ReadonlySet<string> = new Set([
  'Abilene', 'Albany', 'Athens', 'Auburn', 'Augusta', 'Aurora', 'Beaumont', 'Bend',
  'Billings', 'Birmingham', 'Bismarck', 'Bloomington', 'Bridgeport', 'Buffalo', 'Casper',
  'Charleston', 'Chico', 'Clarksville', 'Columbia', 'Columbus', 'Davenport', 'Duluth',
  'Eugene', 'Fayetteville', 'Flint', 'Frederick', 'Gainesville', 'Garden City',
  'Greenville', 'Indio', 'Jackson', 'Johnson City', 'Jonesboro', 'Lafayette', 'Lancaster',
  'Lexington', 'Lincoln', 'Logan', 'Longview', 'Lowell', 'Macon', 'Madison', 'Mansfield',
  'Medford', 'Midland', 'Mobile', 'Montgomery', 'Newark', "O'Fallon", 'Oceanside', 'Peoria',
  'Portland', 'Providence', 'Reading', 'Richmond', 'Rochester', 'Salem', 'Santa Maria',
  'Santa Rosa', 'Springfield', 'St. Cloud', 'St. George', 'Toledo', 'Tyler', 'Waterloo',
  'Williston', 'Wilmington', 'Worcester',
]); // prettier-ignore

/** One plain word: "St. Louis" is "StLouis". */
const plain = (name: string): string => name.replaceAll(/[^A-Za-z0-9]/g, '');

/** "#Michigan". */
export function stateTag(code: string): string {
  const name = STATES.find(([state]) => state === code)?.[1] ?? code;
  return STATE_TAGS[code] ?? `#${plain(name)}`;
}

/** "#FortWayne", "#PortlandME". */
export function cityTag({ name, state, onMap }: Named): string {
  if (onMap && name === 'New York') return '#NYC';
  if (state === 'DC') return '#WashingtonDC';
  return `#${plain(name)}${!onMap || TWIN_CITIES.has(name) ? state : ''}`;
}

/** The months a day without school is a snow day to people. */
const SNOW_MONTHS = new Set(['11', '12', '01', '02', '03']);

/**
 * The reel's hashtags, the area first: its states, its cities, then one or two that say what it
 * is. `warm` is whether the record names floods, storms or a hurricane more than snow and ice.
 */
export function tagsOf({
  states,
  cities,
  lead,
  day,
  warm,
}: {
  states: readonly string[];
  cities: readonly Named[];
  lead: Shown;
  day: string;
  warm: boolean;
}): string[] {
  const general = [lead === LATE ? '#SchoolDelays' : '#SchoolClosings'];
  if (SNOW_MONTHS.has(day.slice(5, 7)) && !warm) general.unshift('#SnowDay');
  const seen = new Set<string>();
  const area = [...states.map(stateTag), ...cities.map(cityTag)].filter((tag) => {
    const word = tag.toLowerCase();
    return !seen.has(word) && seen.add(word);
  });
  return [...area.slice(0, MOST_TAGS - general.length), ...general];
}

/** The whole caption. */
export function captionOf(words: string, tags: readonly string[]): string {
  return `${words}\n\nsnowlightmap.com\n\n${tags.join(' ')}`;
}

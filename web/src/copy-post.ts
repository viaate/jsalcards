/**
 * The words of the owner's post page (post.html, src/post/PostPage.svelte): the page's own few,
 * and the reply, the post and the picture's lines it writes for a town. It loads with that page
 * alone. The same rules hold here as in src/copy.ts, and `npm run lint:copy` reads this file as
 * the site's copy (scripts/check-copy.mjs COPY_MODULES).
 */

import type { LocalDate } from './types/generated';
import { STATES } from './search/states.ts';

/** What each status is called: closed, delayed, remote, early dismissal (types/generated Status). */
const STATUS_WORDS = ['closed', 'delayed', 'remote', 'dismissing early'] as const;
const HEADLINES = [
  'school closings',
  'school delays',
  'remote learning',
  'early dismissals',
] as const;
const STATUS_TAGS = ['#SchoolClosings', '#SchoolDelays', '#RemoteLearning', '#EarlyDismissal'];

export const postCopy = Object.freeze({
  title: 'Make a post',
  field: 'Town, district or school',
  none: 'No match.',
  reading: 'Reading the map',
  drawing: 'Making the picture',
  reply: 'Reply',
  post: 'Post',
  share: 'Share',
  copyWords: 'Copy words',
  copied: 'Copied',
  copyFailed: 'Not copied. Hold the words to copy them.',
  copy: 'Copy',
  notCopied: 'Not copied',
  /** The X accounts of the districts the words name, each with a link to see it is still in use. */
  accounts: 'District accounts',
  account: (name: string) => `@${name}`,
  seeAccount: 'See the account',
  save: 'Save picture',
  words: 'Words',
  stories: 'What to post',
  kinds: 'Kind of words',
  closings: 'Closings',
  chance: 'Chance',
  stale: 'The live files are missing or old, so there is no post. Try again in a few minutes.',
  /** The site's own line about the next chance follows it, where the panel gives one. */
  noChance: 'The map shows no chance here now.',
  noClosings: 'The map shows no closings here now.',
  /** Both of them; the site's own line about the next chance follows it too. */
  nothing: 'The map shows no closings and no chance here now.',
  noSchools: 'No schools near here.',
  noPicture: 'The picture was not made. Pick the place again.',
  noMap: 'The map did not draw, so the picture has the words alone.',
  link: 'Open the link',
  copyLink: 'Copy link',
});

export type Counts = readonly [number, number, number, number];

interface StoryBase {
  /** The town, or the district, as people call it ("Fort Wayne"). */
  readonly place: string;
  /** Its state's code ("IN"). */
  readonly state: string;
  /** The numbers are for several districts around the town. */
  readonly area: boolean;
  /** The one district the numbers are for, where its name is not the place's. */
  readonly district: string | null;
  readonly day: LocalDate;
  readonly when: 'today' | 'tomorrow';
  readonly updated: Date;
  readonly timeZone: string;
  /** Snow or ice is the reason (for a chance: nothing else is). */
  readonly snow: boolean;
  /** "snowlightmap.com/districts/in/fort-wayne-community-schools-1803630/". */
  readonly link: string;
  /** The town's hashtag, or null. */
  readonly tag: string | null;
}

export interface ChanceStory extends StoryBase {
  readonly kind: 'chance';
  /** The lowest and the highest number the map shows there: "61", "<1". */
  readonly low: string;
  readonly high: string;
  /** Each district's own number, the biggest district first. */
  readonly districts: readonly { readonly name: string; readonly number: string }[];
}

export interface ClosingsStory extends StoryBase {
  readonly kind: 'closings';
  readonly counts: Counts;
  readonly schools: number;
  /** The districts that have the status most of the schools have, the most schools first. */
  readonly districts: readonly string[];
}

export type PostStory = ChanceStory | ClosingsStory;

/** What the map shows here, for the page's own line about it; the words never have it. */
export interface HereNow {
  /** The school picked, where it shows a status of its own: its place in Counts. */
  readonly school: {
    readonly name: string;
    readonly status: 0 | 1 | 2 | 3;
    readonly day: LocalDate;
    readonly when: 'today' | 'tomorrow';
  } | null;
  /** The schools that show one, where they are too few for a closings post; null where one is made. */
  readonly few:
    | {
        readonly counts: Counts;
        readonly day: LocalDate;
        readonly when: 'today' | 'tomorrow';
      }
    | 'none'
    | null;
}

const numberFormat = new Intl.NumberFormat('en-US');

/** "Thu, Jan 7". */
function dayText(day: LocalDate): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));
}

/**
 * Why a place has no closings post, and what the map shows for the school picked: "2 schools here
 * are closed or delayed today (Thu, Jan 7). That is too few for a closings post." Empty where
 * there is a post and nothing more to say.
 */
export function hereText({ school, few }: HereNow): string {
  const on = ({ when, day }: { readonly when: string; readonly day: LocalDate }): string =>
    `${when} (${dayText(day)})`;
  const own =
    school === null ? '' : `${school.name} is ${STATUS_WORDS[school.status]} ${on(school)}.`;
  if (few === null) return own;
  if (few === 'none') return own === '' ? postCopy.noClosings : own;
  const said = STATUS_WORDS.filter((_, status) => (few.counts[status] ?? 0) > 0);
  const last = said.pop() ?? '';
  const words = said.length === 0 ? last : `${said.join(', ')} or ${last}`;
  if (own !== '') return `${own} Too few schools here are ${words} for a closings post.`;
  const total = few.counts.reduce((sum, count) => sum + count, 0);
  const schools = total === 1 ? '1 school here is' : `${String(total)} schools here are`;
  return `${schools} ${words} ${on(few)}. That is too few for a closings post.`;
}

/** "5:10 PM ET". */
function clockText(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
    timeZoneName: 'shortGeneric',
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((each) => each.type === type)?.value ?? '';
  return `${part('hour')}:${part('minute')} ${part('dayPeriod')} ${part('timeZoneName')}`.trim();
}

function stateName(code: string): string {
  return STATES.find(([state]) => state === code)?.[1] ?? code;
}

export const NEW_YORK_CITY = 'New York City';
const WASHINGTON = 'Washington, D.C.';
const DC_SCHOOLS = 'D.C. Public Schools';

/** Whether a place's name needs no state after it (pipeline social/storm.py place_words). */
export function saysItsState(place: string): boolean {
  return place === NEW_YORK_CITY || place === WASHINGTON || place === DC_SCHOOLS;
}

/** "Fort Wayne area, Indiana", "New York City area", "District of Columbia". */
function placeText({ place, area, state }: PostStory): string {
  const where = `${place}${area ? ' area' : ''}`;
  return saysItsState(place) || place === stateName(state)
    ? where
    : `${where}, ${stateName(state)}`;
}

/** Towns whose name in the search index is not the one in use, where no rule of townName gives it. */
const TOWN_NAMES: ReadonlyMap<string, string> = new Map([
  ['Boise City, ID', 'Boise'],
  ['Islamorada, Village of Islands, FL', 'Islamorada'],
  ['Lexington-Fayette, KY', 'Lexington'],
  ['New York, NY', NEW_YORK_CITY],
  ['Penn State Erie (Behrend), PA', 'Penn State Behrend'],
  ['Tharptown (Uniontown), PA', 'Tharptown'],
  ['Tonawanda Town, NY', 'Town of Tonawanda'],
  ['Village of Oak Creek (Big Park), AZ', 'Village of Oak Creek'],
  ['Washington, DC', WASHINGTON],
]);

/**
 * A town by the name people call it, from the Census's legal one in the search index, much as the
 * map's own labels have it (scripts/build-geo.mjs cityName): a city joined with its county is the
 * part before it ("Louisville/Jefferson County metro government (balance)"), one known by another
 * name says it in brackets ("San Buenaventura (Ventura)"), and some in Massachusetts end in "Town".
 */
export function townName(name: string, state: string): string {
  const inUse = TOWN_NAMES.get(`${name}, ${state}`);
  if (inUse !== undefined) return inUse;
  if (state === 'MA') return name.replace(/ Town$/u, '');
  if (!/\(balance\)$| County$/u.test(name)) return /\(([^()]+)\)$/u.exec(name)?.[1] ?? name;
  const joined = name
    .replace(/ \(balance\)$/u, '')
    .replace(/ (?:city|(?:unified|consolidated|metropolitan|metro) government)$/u, '');
  // A county with no city in its name keeps it: "Greeley County".
  return joined.split(/[-/,]/u)[0] ?? joined;
}

/** "64%", "61 to 70%", "less than 1%", "up to 3%". */
function chanceText({ low, high }: ChanceStory): string {
  if (low === high) {
    if (low === '<1') return 'less than 1%';
    return low === '>99' ? 'more than 99%' : `${low}%`;
  }
  if (low === '<1') return `up to ${high}%`;
  return high === '>99' ? `at least ${low}%` : `${low} to ${high}%`;
}

/** "a 64% chance", "an 8% chance", "less than a 1% chance". */
function aChance(story: ChanceStory): string {
  const an = (number: string): string => (/^(?:8|11$|18$)/u.test(number) ? 'an' : 'a');
  const { low, high } = story;
  if (low === high) {
    if (low === '<1') return 'less than a 1% chance';
    return low === '>99' ? 'more than a 99% chance' : `${an(low)} ${low}% chance`;
  }
  if (low === '<1') return `up to ${an(high)} ${high}% chance`;
  return high === '>99'
    ? `at least ${an(low)} ${low}% chance`
    : `${an(low)} ${low} to ${high}% chance`;
}

const dayOff = (story: PostStory): string => (story.snow ? 'a snow day' : 'no school');
const schoolsText = (count: number): string =>
  `${numberFormat.format(count)} ${count === 1 ? 'school' : 'schools'}`;

/** The last words of a district's name that alone read as one school's ("Kern High"). */
const ONE_SCHOOL =
  /\b(?:elementary|middle|high|junior|primary|intermediate|secondary|central|regional|memorial|collegiate|academy|charter|school|k-?(?:8|12))$/iu;

/**
 * A district's name as a post writes it, so nobody takes a district of several schools for one of
 * them: "Kern High district". One that is a single school keeps its name.
 */
export function clearDistrict(name: string, schools: number): string {
  return schools > 1 && ONE_SCHOOL.test(name) ? `${name} district` : name;
}

/**
 * The districts whose name in the directory says no place, buries it, or, cut short, reads as the
 * whole city (pipeline social/storm.py KNOWN_AS).
 */
export const DISTRICT_NAMES: Readonly<Record<string, string>> = {
  '0803360': 'Denver',
  '0806480': 'Widefield',
  '1100030': DC_SCHOOLS,
  '1602100': 'West Ada',
  '5000395': 'Essex Westford',
};
/** What already says that a number is a district's, or is no district's at all. */
const NUMBER_SAID =
  /\b(?:district|region|unit|academy|charter|school|high|rsu|msad|sad|sau|aos|boces|cusd)\b/iu;

/**
 * A district by the name people call it, from the short one its panel shows (app/school.ts
 * ownDistrict): a number alone is said to be its district's ("Joliet District 86", never "Joliet
 * 86"), as the automatic posts say it (pipeline social/storm.py district_name), "MSD Lawrence
 * Township" is said without its letters, and "Brooklyn Charter School (the)" without its ending.
 */
export function districtName(id: string, shown: string): string {
  const known = DISTRICT_NAMES[id];
  if (known !== undefined) return known;
  const name = shown
    .replace(/^MSD (?:of )?(?=\S)/u, '')
    .replace(/\b(?:Boces\b|(?:Rsu|Msad|Sad|Sau|Aos)(?= \d))/gu, (letters) => letters.toUpperCase())
    .replace(/(?<= )0+(?=[1-9])/gu, '')
    .replace(/ \(the\)$/u, '');
  const [, place, number] = /^(.*[\p{L}.)]) (\d+[A-Za-z]?)$/u.exec(name) ?? [];
  return place === undefined || number === undefined || NUMBER_SAID.test(place)
    ? name
    : `${place} District ${number}`;
}

/** A district with the name of the town, or of another one, across the line: "Kansas City (Kansas)". */
export function inState(name: string, state: string): string {
  return `${name} (${stateName(state)})`;
}

/** A district within a sentence: "Fort Wayne district", "Joliet District 86", "D.C. Public Schools". */
function asDistrict(name: string): string {
  return /\bDistrict\b|\bSchools$/u.test(name) ? name : `${name} district`;
}

/** The status most of the schools have; the first of equals. */
export function leadOf(counts: Counts): 0 | 1 | 2 | 3 {
  return counts.indexOf(Math.max(...counts)) as 0 | 1 | 2 | 3;
}

/** A name as one hashtag, "#FortWayne", or null where it makes none that reads. */
export function tagOf(name: string, end = ''): string | null {
  if (name.startsWith(NEW_YORK_CITY)) return '#NYC';
  if (name === WASHINGTON) return '#WashingtonDC';
  const letters = name.normalize('NFD').replace(/[^A-Za-z0-9 -]/gu, '');
  const words = letters.split(/[ -]+/u).filter((word) => word !== '');
  const joined = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('');
  return /[A-Za-z]{3}/u.test(joined) && !/^\d/u.test(joined) ? `#${joined}${end}` : null;
}

function tagsOf(story: PostStory): string[] {
  const district = story.district?.includes(' ') === true ? story.district : null;
  const lead = story.kind === 'closings' ? leadOf(story.counts) : 0;
  const tags = [
    `#${story.state}wx`,
    story.tag,
    district === null ? null : tagOf(district),
    story.kind === 'closings' ? (STATUS_TAGS[lead] ?? null) : null,
    story.snow && lead === 0 ? '#SnowDay' : story.kind === 'chance' ? '#NoSchool' : null,
  ];
  return [...new Set(tags.filter((tag) => tag !== null))];
}

/** A text's length as X counts it: a link is 23, a character past its Latin ranges is 2. */
export function xLength(text: string): number {
  let length = 0;
  for (const char of text.replace(/(?:https?:\/\/)?snowlightmap\.com\S*/gu, 'x'.repeat(23))) {
    const code = char.codePointAt(0) ?? 0;
    const single =
      code <= 4351 ||
      (code >= 8192 && code <= 8205) ||
      (code >= 8208 && code <= 8223) ||
      (code >= 8242 && code <= 8247);
    length += single ? 1 : 2;
  }
  return length;
}

const X_LIMIT = 280;

/** "126/280": how much of a post the words fill. */
export function postCount(text: string): string {
  return `${String(xLength(text))}/${String(X_LIMIT)}`;
}

/** Words, and how many of the story's districts they name, the first ones first. */
export interface Words {
  readonly text: string;
  readonly named: number;
}

/** The first of `words` that fits a post, else the last. */
function fitting(words: readonly Words[]): Words {
  return (
    words.find(({ text }) => xLength(text) <= X_LIMIT) ?? words.at(-1) ?? { text: '', named: 0 }
  );
}

function joined(names: readonly string[]): string {
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
}

/** Short and friendly, for a person who asked: no hashtags. */
export function replyText(story: PostStory): string {
  const day = `${story.when} (${dayText(story.day)})`;
  const where = `${story.place}${story.area ? ' area' : ''}`;
  const by = story.district === null ? '' : ` (${asDistrict(story.district)})`;
  if (story.kind === 'chance') {
    const who = story.area ? `Schools in the ${where} have` : `${where}${by} has`;
    return `${who} ${aChance(story)} of ${dayOff(story)} ${day}.\nSee your school: ${story.link}`;
  }
  const lead = leadOf(story.counts);
  const count = schoolsText(story.counts[lead]);
  return `${where}${by}: ${count} ${STATUS_WORDS[lead]} ${day}.\nSee your school: ${story.link}`;
}

/** The words of a kind for a story. A reply for an area names no district; one district is named. */
export function wordsOf(kind: 'reply' | 'post', story: PostStory): Words {
  const words = kind === 'post' ? postWords(story) : { text: replyText(story), named: 0 };
  return story.area ? words : { ...words, named: 1 };
}

export function postText(story: PostStory): string {
  return postWords(story).text;
}

/** The whole post: the place and the number first, then a fact a line, the link and hashtags. */
function postWords(story: PostStory): Words {
  const updated = `Updated ${clockText(story.updated, story.timeZone)}`;
  const tags = tagsOf(story);
  const end = [`See your school: ${story.link}`, tags.join(' ')];
  if (story.kind === 'chance') {
    const first = `${placeText(story)}: ${chanceText(story)} chance of ${dayOff(story)} ${story.when}`;
    const facts = (names: number): string[] => {
      if (!story.area) return story.district === null ? [] : [`• ${asDistrict(story.district)}`];
      const some = story.districts.slice(0, names);
      const listed =
        story.low === story.high
          ? joined(some.map((each) => each.name))
          : some.map((each) => `${each.name} ${each.number}%`).join(', ');
      return listed === '' ? [] : [`• ${listed}`];
    };
    const text = (named: number): Words => ({
      text: [first, '', ...facts(named), `For ${dayText(story.day)}. ${updated}`, ...end].join(
        '\n',
      ),
      named,
    });
    return fitting([4, 3, 2, 1, 0].map(text));
  }
  const lead = leadOf(story.counts);
  const total = story.counts[lead];
  const share = Math.floor((100 * total) / Math.max(story.schools, 1));
  const of =
    total === story.schools
      ? story.area
        ? ' (every school)'
        : ''
      : share >= 10
        ? ` (${String(share)}% of ${story.area ? 'area' : 'its'} schools)`
        : '';
  const all = total === 2 ? 'both schools' : `all ${schoolsText(total)}`;
  const told = total === story.schools && total > 1 ? all : schoolsText(total);
  const main = story.area
    ? `• ${schoolsText(total)} ${STATUS_WORDS[lead]}${of}`
    : `• ${story.district ?? story.place}: ${told} ${STATUS_WORDS[lead]}${of}`;
  const others = story.counts.flatMap((count, status) =>
    status === lead || count === 0
      ? []
      : [`• ${numberFormat.format(count)} ${STATUS_WORDS[status] ?? ''}`],
  );
  const text = (named: number, more: boolean): Words => ({
    text: [
      `${placeText(story)}: ${HEADLINES[lead]} ${story.when}`,
      '',
      main,
      ...(more ? others : []),
      ...(story.area && named > 0 && story.districts.length > 0
        ? [`• Includes ${joined(story.districts.slice(0, named))}`]
        : []),
      '',
      // Tomorrow's closings: the day they are for, never the day they were read.
      story.when === 'today'
        ? `${updated}, ${dayText(story.day)}`
        : `For ${dayText(story.day)}. ${updated}`,
      ...end,
    ].join('\n'),
    named,
  });
  return fitting([text(3, true), text(2, true), text(1, true), text(0, true), text(0, false)]);
}

/** The picture's own lines. */
export interface PictureWords {
  readonly place: string;
  /** "64%", "127". */
  readonly number: string;
  readonly words: readonly [string, string];
  readonly of: string | null;
  readonly when: readonly string[];
  /** The status it counts, or null for a chance. */
  readonly status: 0 | 1 | 2 | 3 | null;
  readonly alt: string;
}

export function pictureWords(story: PostStory): PictureWords {
  const place = placeText(story);
  const clock = clockText(story.updated, story.timeZone);
  const when =
    story.when === 'today'
      ? [`${dayText(story.day)} · ${clock}`]
      : [`Tomorrow (${dayText(story.day)})`, `Updated ${clock}`];
  const whole =
    story.kind === 'closings' &&
    !story.area &&
    story.counts[leadOf(story.counts)] === story.schools;
  const own = story.district === null ? null : asDistrict(story.district);
  // "All of the Fort Wayne district", "All of Joliet District 86".
  const all = own?.endsWith(' district') === true ? `All of the ${own}` : `All of ${own ?? ''}`;
  const of = whole && own !== null ? all : own;
  if (story.kind === 'chance') {
    const number = story.low === story.high ? `${story.low}%` : `${story.low}–${story.high}%`;
    const words = story.snow
      ? (['chance of a', 'snow day'] as const)
      : (['chance of', 'no school'] as const);
    const alt = `${place}: ${chanceText(story)} chance of ${dayOff(story)}, ${dayText(story.day)}`;
    return { place, number, words, of, when, status: null, alt };
  }
  const status = leadOf(story.counts);
  const count = story.counts[status];
  const words = [count === 1 ? 'school' : 'schools', STATUS_WORDS[status]] as const;
  const number = numberFormat.format(count);
  const alt = `${place}: ${number} ${words[0]} ${words[1]}, ${dayText(story.day)}`;
  return { place, number, words, of, when, status, alt };
}

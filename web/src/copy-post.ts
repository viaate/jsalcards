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
  save: 'Save picture',
  words: 'Words',
  stories: 'What to post',
  kinds: 'Kind of words',
  closings: 'Closings',
  chance: 'Chance',
  stale: 'The live files are missing or old, so there is no post. Try again in a few minutes.',
  /** The site's own line about the next chance follows it, where the panel gives one. */
  noChance: 'The map shows no chance here now.',
  noSchools: 'No schools near here.',
  noPicture: 'The picture was not made. Pick the place again.',
  noMap: 'The map did not draw, so the picture has the words alone.',
  link: 'Open the link',
});

export type Counts = readonly [number, number, number, number];

interface StoryBase {
  /** The town, or the district ("Fort Wayne"). */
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
  /** "snowlightmap.com/?district=1803630". */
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
  /** The biggest districts with a school in it, by name. */
  readonly districts: readonly string[];
}

export type PostStory = ChanceStory | ClosingsStory;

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

/** "Fort Wayne area, Indiana". */
function placeText({ place, area, state }: PostStory): string {
  return `${place}${area ? ' area' : ''}, ${stateName(state)}`;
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

/** The status most of the schools have; the first of equals. */
export function leadOf(counts: Counts): 0 | 1 | 2 | 3 {
  return counts.indexOf(Math.max(...counts)) as 0 | 1 | 2 | 3;
}

/** A name as one hashtag, "#FortWayne", or null where it makes none that reads. */
export function tagOf(name: string, end = ''): string | null {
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

/** The first of `texts` that fits a post, else the last. */
function fitting(texts: readonly string[]): string {
  return texts.find((text) => xLength(text) <= X_LIMIT) ?? texts.at(-1) ?? '';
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
  const by = story.district === null ? '' : ` (${story.district} district)`;
  if (story.kind === 'chance') {
    const who = story.area ? `Schools in the ${where} have` : `${where}${by} has`;
    return `${who} ${aChance(story)} of ${dayOff(story)} ${day}.\nSee your school: ${story.link}`;
  }
  const lead = leadOf(story.counts);
  const count = schoolsText(story.counts[lead]);
  return `${where}${by}: ${count} ${STATUS_WORDS[lead]} ${day}.\nSee your school: ${story.link}`;
}

/** The whole post: the place and the number first, then a fact a line, the link and hashtags. */
export function postText(story: PostStory): string {
  const updated = `Updated ${clockText(story.updated, story.timeZone)}`;
  const tags = tagsOf(story);
  const end = [`See your school: ${story.link}`, tags.join(' ')];
  if (story.kind === 'chance') {
    const first = `${placeText(story)}: ${chanceText(story)} chance of ${dayOff(story)} ${story.when}`;
    const facts = (names: number): string[] => {
      if (!story.area) return story.district === null ? [] : [`• ${story.district} district`];
      const some = story.districts.slice(0, names);
      const listed =
        story.low === story.high
          ? joined(some.map((each) => each.name))
          : some.map((each) => `${each.name} ${each.number}%`).join(', ');
      return listed === '' ? [] : [`• ${listed}`];
    };
    const text = (names: number): string =>
      [first, '', ...facts(names), `For ${dayText(story.day)}. ${updated}`, ...end].join('\n');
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
  const whole = total === story.schools && total > 1 ? 'all ' : '';
  const main = story.area
    ? `• ${schoolsText(total)} ${STATUS_WORDS[lead]}${of}`
    : `• ${story.district ?? story.place}: ${whole}${schoolsText(total)} ${STATUS_WORDS[lead]}${of}`;
  const others = story.counts.flatMap((count, status) =>
    status === lead || count === 0
      ? []
      : [`• ${numberFormat.format(count)} ${STATUS_WORDS[status] ?? ''}`],
  );
  const text = (names: number, more: boolean): string =>
    [
      `${placeText(story)}: ${HEADLINES[lead]} ${story.when}`,
      '',
      main,
      ...(more ? others : []),
      ...(story.area && names > 0 && story.districts.length > 0
        ? [`• Includes ${joined(story.districts.slice(0, names))}`]
        : []),
      '',
      // Tomorrow's closings: the day they are for, never the day they were read.
      story.when === 'today'
        ? `${updated}, ${dayText(story.day)}`
        : `For ${dayText(story.day)}. ${updated}`,
      ...end,
    ].join('\n');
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
  const own = story.district;
  const of = own === null ? null : whole ? `All of the ${own} district` : `${own} district`;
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

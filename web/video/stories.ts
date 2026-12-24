/**
 * The true stories of schools that closed for an odd reason (stories.json), and the checks each
 * one passes before a video is made of it. A story's words are written by hand from its sources;
 * nothing here writes or changes any.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { STATES } from '../src/search/states.ts';
import { readScript } from './script.ts';

export interface Source {
  readonly url: string;
  readonly publisher: string;
  readonly title: string;
  readonly date: string;
  /** What this source itself says that the story uses. */
  readonly says: string;
}

export interface Tale {
  readonly key: string;
  /** "a goose". */
  readonly reason: string;
  /** The school, or the district when all of it closed. */
  readonly school: string;
  readonly town: string;
  /** Postal code. */
  readonly state: string;
  /** The first day it was closed: YYYY-MM-DD. */
  readonly date: string;
  /** A school that let students go early did not close: it is never said to have. */
  readonly how: (typeof HOW)[number];
  /** The schools the picture lights: their ids in the school directory (NCES). */
  readonly schools: readonly string[];
  /** The one of them the camera goes to; without it, the one in their middle. */
  readonly visit?: string;
  /** Longitude and latitude, for a school the directory no longer has. */
  readonly place?: readonly [number, number];
  /** What the voice says (script.ts). */
  readonly lines: readonly string[];
  /** Each fact the lines use, and the sources (1, 2, …) that say it. */
  readonly facts: readonly { readonly fact: string; readonly sources: readonly number[] }[];
  readonly sources: readonly Source[];
  /** Why a stranger would send it to a friend, 1 to 10. */
  readonly share: number;
}

export const HOW = ['closed', 'sent students home early'] as const;

/** What a first line says of a school that let its students go early, and what a closed one may not. */
const EARLY = / sent \w+ home | let out early /;
const NOT_CLOSED = /\b(early|dismiss\w*|sent\b.*\bhome|let\b.*\bout)\b/i;

/** The states' numbers in a school's id (its first two digits), in the order of STATES. */
const NUMBERS = Array.from({ length: 56 }, (_, i) => i + 1).filter(
  (n) => ![3, 7, 14, 43, 52].includes(n),
);

/** Whether a public school's id is of `state`; another kind of id does not say. */
function isIn(id: string, state: string): boolean {
  const at = STATES.findIndex(([code]) => code === state);
  return !/^\d{12}$/.test(id) || Number(id.slice(0, 2)) === NUMBERS[at];
}

/** Whether `day` is one the calendar has. */
function isDay(day: string): boolean {
  const at = new Date(`${day}T00:00:00Z`);
  return (
    /^(19|20)\d\d-\d\d-\d\d$/.test(day) &&
    !Number.isNaN(at.getTime()) &&
    at.toISOString().startsWith(day)
  );
}

/** Words that many schools' names share, so they do not say which school it is. */
const COMMON =
  /^(the|and|for|of|at|saint|elementary|middle|junior|senior|high|school|schools|public|district|county|city|area|community|unified|independent|central|north|south|east|west|new|isd|cusd|usd)$/;

/**
 * Whether the directory's names for a school (its own and its district's) are of the school a
 * story tells of: they share a word that is not one every school has.
 */
export function isOf(tale: Pick<Tale, 'school' | 'town'>, names: readonly string[]): boolean {
  const words = (text: string): string[] =>
    (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 2 && !COMMON.test(w));
  const told = new Set(words(`${tale.school} ${tale.town}`));
  return names.flatMap(words).some((word) => told.has(word));
}

/** How long a script may be, in spoken words: 15 to 25 seconds. */
export const WORDS = { least: 38, most: 76 };

/** What is wrong with a story, or an empty list. */
export function wrongWith(tale: Tale): string[] {
  const wrong: string[] = [];
  const bad = (what: string): void => {
    wrong.push(`${tale.key}: ${what}`);
  };
  if (!/^[a-z0-9-]+$/.test(tale.key)) bad('its key is no file name');
  if (!isDay(tale.date)) bad('it has no whole date');
  if (!STATES.some(([code]) => code === tale.state)) bad('no such state');
  if ((tale.schools.length === 0) === (tale.place === undefined)) bad('it has no one place');
  if (!HOW.includes(tale.how)) bad('it does not say how the school closed');
  if (tale.schools.some((id) => !isIn(id, tale.state))) bad('a school of it is in another state');
  if (tale.visit !== undefined && !tale.schools.includes(tale.visit)) {
    bad('the camera goes to a school that is not its own');
  }
  if (tale.facts.length === 0) bad('it has no facts');
  const [headline = ''] = tale.lines;
  if (tale.how === 'closed' ? NOT_CLOSED.test(headline) : !EARLY.test(headline)) {
    bad('its first line says it closed another way');
  }
  const publishers = new Set(tale.sources.map(({ publisher }) => publisher.toLowerCase()));
  if (publishers.size < 2) bad('it has fewer than two sources');
  if (tale.sources.some(({ url }) => !/^https?:\/\/[^\s]+$/.test(url)))
    bad('a source has no address');
  for (const { fact, sources } of tale.facts) {
    if (sources.length === 0 || sources.some((n) => tale.sources[n - 1] === undefined)) {
      bad(`no source says: ${fact}`);
    }
  }
  if (tale.lines.length < 5)
    bad('the picture needs five lines: what, where, two of story, the map');
  try {
    const { spoken } = readScript(tale.lines);
    if (spoken.length < WORDS.least || spoken.length > WORDS.most) {
      bad(`${String(spoken.length)} words is not ${String(WORDS.least)} to ${String(WORDS.most)}`);
    }
    if (!spoken.join(' ').endsWith('snowlight map dot com.')) bad('it does not end at the map');
  } catch (error) {
    bad((error as Error).message);
  }
  if (tale.lines.some((line) => /[!—"“”]/.test(line))) bad('a line holds a mark no caption has');
  return wrong;
}

/** The stories, the ones people would most want to send first. */
export function readTales(file = join(import.meta.dirname, 'stories.json')): Tale[] {
  const { stories } = JSON.parse(readFileSync(file, 'utf8')) as { stories: Tale[] };
  return [...stories].sort((a, b) => b.share - a.share || (a.key < b.key ? -1 : 1));
}

export function stateName(code: string): string {
  return STATES.find(([at]) => at === code)?.[1] ?? code;
}

const MONTHS =
  'January February March April May June July August September October November December';

/** "September 19, 2025". */
export function longDate(day: string): string {
  const month = MONTHS.split(' ')[Number(day.slice(5, 7)) - 1] ?? '';
  return `${month} ${String(Number(day.slice(8, 10)))}, ${day.slice(0, 4)}`;
}

/** "FOX56 WOLF-TV, carried by CBS Austin" by its first name: whoever reported it. */
export function shortName(publisher: string): string {
  return publisher.split(/ \(|, | \/ | via | with | report | newsletter/)[0] ?? publisher;
}

/** The post's own words. */
export function talePost(tale: Tale): string {
  return [
    tale.how === 'closed'
      ? `Closed because of ${tale.reason}:`
      : `Students sent home early because of ${tale.reason}:`,
    `${tale.school}, ${tale.town}, ${stateName(tale.state)}, ${longDate(tale.date)}.`,
    '',
    'School closings on one live map: snowlightmap.com',
    `Sources: ${[...new Set(tale.sources.map(({ publisher }) => shortName(publisher)))].join(', ')}`,
    'The voice is computer made. Map data © OpenStreetMap contributors.',
  ].join('\n');
}

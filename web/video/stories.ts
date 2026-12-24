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
  /** A school that let everyone go before noon did not close: it is never said to have. */
  readonly how: (typeof HOW)[number];
  /** The schools the picture lights: their ids in the school directory (NCES). */
  readonly schools: readonly string[];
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

export const HOW = ['closed', 'sent everyone home early'] as const;

/** How long a script may be, in spoken words: 15 to 25 seconds. */
export const WORDS = { least: 38, most: 76 };

/** What is wrong with a story, or an empty list. */
export function wrongWith(tale: Tale): string[] {
  const wrong: string[] = [];
  const bad = (what: string): void => {
    wrong.push(`${tale.key}: ${what}`);
  };
  if (!/^[a-z0-9-]+$/.test(tale.key)) bad('its key is no file name');
  if (!/^(19|20)\d\d-\d\d-\d\d$/.test(tale.date)) bad('it has no whole date');
  if (!STATES.some(([code]) => code === tale.state)) bad('no such state');
  if ((tale.schools.length === 0) === (tale.place === undefined)) bad('it has no one place');
  if (!HOW.includes(tale.how)) bad('it does not say how the school closed');
  if ((tale.how === 'closed') === / sent \w+ home /.test(tale.lines[0] ?? '')) {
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

/** The post's own words. */
export function talePost(tale: Tale): string {
  return [
    tale.how === 'closed'
      ? `Closed because of ${tale.reason}:`
      : `Everyone sent home early because of ${tale.reason}:`,
    `${tale.school}, ${tale.town}, ${stateName(tale.state)}, ${longDate(tale.date)}.`,
    '',
    'School closings on one live map: snowlightmap.com',
    `Sources: ${[...new Set(tale.sources.map(({ publisher }) => publisher))].join(', ')}`,
    'The voice is computer made. Map data © OpenStreetMap contributors.',
  ].join('\n');
}

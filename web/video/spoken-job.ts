/** What the page of a spoken video (talk.ts) is given: the captions, and the facts to draw. */
import type { Phrase } from './phrases.ts';
import type { School } from './story.ts';
import type { Line } from './town-time.ts';
import type { Caption } from './town-words.ts';

interface Spoken {
  readonly seconds: number;
  /** The captions, in order; seconds from the video's start. */
  readonly phrases: readonly Phrase[];
  /** Every school's place, longitude and latitude in turn: the plain dots. */
  readonly dots: readonly number[];
}

/** A school that closed for an odd reason. */
export interface WhyJob extends Spoken {
  readonly kind: 'why';
  /** Its key in stories.json: a few stories have a play of their own (looks/plays.ts). */
  readonly story: string;
  /** "a goose": what the school closed because of. */
  readonly reason: string;
  /** Which of `places` the camera goes to, or null for the one in their middle. */
  readonly visit: number | null;
  /** What the school did: only the first may be written as closed. */
  readonly how: 'closed' | 'sent students home early';
  /** "McKay Elementary School", or the district when all of it closed. */
  readonly school: string;
  /** "Fitchburg, Massachusetts". */
  readonly town: string;
  /** "September 2025", or the day. */
  readonly when: string;
  /** Where the school is; every school of a district that closed whole. */
  readonly places: readonly School[];
  /** The schools that closed on one real day (closings.ts), longitude and latitude in turn, the first first. */
  readonly closings: readonly number[];
  /** What they are: "928 schools closed Tue, Dec 15". */
  readonly closed: string;
}

/** One area of a "get ready" video. */
export interface ReadyPlace {
  /** "Fort Wayne area" and "Indiana", as the picture writes them. */
  readonly name: string;
  readonly state: string;
  readonly chance: number;
  /** "a snow day" or "no school". */
  readonly outcome: string;
  /** Seconds: when the voice starts on it and when it says its number. */
  readonly from: number;
  readonly number: number;
  /** Each school's place and chance. */
  readonly schools: readonly (readonly [lon: number, lat: number, chance: number])[];
}

export interface ReadyJob extends Spoken {
  readonly kind: 'ready';
  /** "Thu, Jan 21". */
  readonly day: string;
  /** "Our estimate at 5:04 PM ET". */
  readonly estimate: string;
  /** "Snow", "Ice" or "Winter weather", and its heaviest hours ("2 to 6 AM") when they are known. */
  readonly coming: string;
  readonly heavy: string | null;
  readonly places: readonly ReadyPlace[];
  /** Seconds: when the voice starts on the weather, and on its last line. */
  readonly weatherFrom: number;
  readonly endFrom: number;
}

/** The last line all "In this town" videos share, over the end of the story's own (looks/town-night.ts). */
export interface NightJob {
  /** Its cut, in seconds of the video. */
  readonly from: number;
  readonly captions: readonly Caption[];
  /** When she says "the chance", "at your school" and "the night before". */
  readonly chance: number;
  readonly school: number;
  readonly before: number;
}

/** An "In this town" video: one shot a line, cut on the song's bars. */
export interface TownJob extends Spoken {
  readonly kind: 'town';
  /** Its key in stories.json: its own shots are in looks/town-plays.ts. */
  readonly story: string;
  /** The story's own bars, lines and captions: `seconds` is the whole video's, with the line after them. */
  readonly bars: number;
  readonly lines: readonly Line[];
  readonly captions: readonly Caption[];
  readonly night: NightJob | null;
  /** "Scranton" and "Pennsylvania", as its sign has them. */
  readonly town: string;
  readonly state: string;
  readonly how: 'closed' | 'sent students home early';
  readonly places: readonly School[];
  readonly visit: number | null;
  readonly closings: readonly number[];
  readonly closed: string;
  /** Instead of a film: one frame of it without captions, under these words (looks/town-type.ts). */
  readonly thumbnail: string | null;
}

export type TalkJob = WhyJob | ReadyJob | TownJob;

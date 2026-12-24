/**
 * What the stage (stage.ts) is given and what it asks of a design (count.ts): how the story's
 * time runs, where the camera goes, and the words over the map.
 */
import type { View } from './camera.ts';
import type { School, Story } from './story.ts';
import type { Pair } from './voice-times.ts';

/** What the page is given: the story and its few words. */
export interface Job {
  readonly story: Story;
  /** "Michigan". */
  readonly place: string;
  /** The school day, YYYY-MM-DD. */
  readonly day: string;
  /** What the schools closed for: "weather", or what --why says. */
  readonly why: string;
  /** The clock's letters: "ET". */
  readonly zone: string;
  /** Beats per minute of the music the build starts and ends on, or null for none. */
  readonly bpm: number | null;
  /** What the clock shows as a voice speaks (voice-times.ts), or null for a video without one. */
  readonly clock: readonly Pair[] | null;
  readonly seconds: number;
  /** What the camera frames (camera.ts fit): the state's outline, or the lit schools. */
  readonly aim: readonly School[];
  /** What the camera starts wide on, or null to start only a little farther out. */
  readonly wide: readonly School[] | null;
  /** Every school's place, longitude and latitude in turn: the plain dots. */
  readonly dots: readonly number[];
}

/** What a frame shows, handed to the design's words. */
export interface Shot {
  readonly frame: number;
  /** Seconds from the start of the video. */
  readonly t: number;
  /** The minute on the clock, on the video's clock; negative on the evening before. */
  readonly minute: number;
  /** The lights drawn now. */
  readonly closed: number;
  readonly late: number;
}

/** A frame before it is drawn: the clock, and how the lights change on it. */
export interface Beat {
  /** The minute the clock and the lights stand at. */
  readonly minute: number;
  /** Whether lights that come on now pulse in (they do while the story builds). */
  readonly pulse: boolean;
}

export interface Design {
  /** Every frame, first to last. */
  readonly beats: readonly Beat[];
  camera(frame: number): View;
  /** Puts its words on the page, once. */
  mount(root: HTMLElement): void;
  /** Sets its words for a frame. */
  paint(shot: Shot): void;
}

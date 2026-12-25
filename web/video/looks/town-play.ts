/**
 * What a story draws in an "In this town" video. town-look.ts does the rest: the town at night, the drop
 * onto the real place, the ending, the captions, the address and the cuts.
 *
 * A play has one shot for each line that has a shot of its own, by the line's number from 0. A shot
 * stands on the real map (`seat`) or on a dark floor of its own, measured in meters (`stage`), and
 * draws from the frame and from `now` alone: the same second always gives the same picture.
 */
import type { TownClock, Now } from '../town-time.ts';
import type { Frame, Point, Seat } from './play.ts';

/** The ending's camera: the whole country, under the captions. */
export const COUNTRY = { lon: -95.9, lat: 38.4, zoom: 2.06, x: 180, y: 448 };
/** How far its northern border is above that place, in CSS pixels. */
export const NORTH = 94;

/** What a play is made from, once. Places are on the world, 0 to 1. */
export interface TownSet {
  /** The school's point, the middle of its buildings, and the way their long side runs, in degrees. */
  readonly heart: Point;
  readonly hub: Point;
  readonly axis: number;
  /** Every school of the story: a whole district's, or the one. */
  readonly places: readonly Point[];
  /** A meter on the world. */
  readonly meter: number;
  /** The song's beats and bars, the shots, when each line is said, and `said` for one word. */
  readonly clock: TownClock;
  /** Where the name Snowlight stands at the end (CSS pixels): its letters' box, the top of the small ones, its line. */
  readonly name: Name;
}

export interface Name {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  /** The top of the small letters: what lies on the name lies here. */
  readonly low: number;
  readonly line: number;
}

/** A camera over a floor in meters: x to the right, y towards us while `bearing` is 0. */
export interface Stage {
  /** What stands under the picture's place `x`, `y` (CSS pixels, 360 by 640). */
  readonly on: Point;
  readonly x: number;
  readonly y: number;
  /** CSS pixels for one meter there: a grown-up of 1.75 m at 100 is 525 pixels of the video high. */
  readonly scale: number;
  /** Degrees from straight down, up to 88, and from north. */
  readonly pitch: number;
  readonly bearing: number;
  /** How clearly the town's houses stand behind it, 0 to 1 (1 when left out): 0 for a shot indoors. */
  readonly town?: number;
}

export interface TownShot {
  readonly seat?: (now: Now) => Seat;
  readonly stage?: (now: Now) => Stage;
  /** Over the ground and under the captions. */
  readonly draw: (frame: Frame, now: Now) => void;
  /** Over all that, our name at the end too; still under the captions. */
  readonly over?: (frame: Frame, now: Now) => void;
  /**
   * On the map: how brightly the school is lit, 0 to 1, and how much of the night town stands. 1
   * when left out. The school's light is warm: blue is only for a school that closed.
   */
  readonly school?: (now: Now) => number;
  readonly town?: (now: Now) => number;
  /** How far the school's light has turned from warm to the blue of a closed one: 0 when left out. */
  readonly closed?: (now: Now) => number;
  /** How far the windows of the house at this place are lit, 0 to 1, and how many rows the school has. */
  readonly windows?: (now: Now, at: Point) => number;
  readonly rows?: number;
  /** Where the middle of the captions stands, from 0 at the top to 1. 0.46 when left out. */
  readonly captions?: number;
  /** Whether her words are written now: not while they say only what already stands there large. */
  readonly written?: (now: Now) => boolean;
  /** Where the town's sign stands (CSS pixels: the middle of its panel), or null for none. */
  readonly sign?: { readonly x: number; readonly y: number } | null;
  /** On the real place: seconds into the shot when the sign's light comes on, and how long it takes to. */
  readonly lights?: readonly [from: number, over: number];
  /** The words "snow days" at the end stay yellow, and have not the blue of the closed schools. */
  readonly warm?: boolean;
  /** A small board that swings down under the sign: how far it hangs, 0 to 1 and a little over. */
  readonly plate?: (now: Now) => { readonly text: string; readonly down: number };
}

/**
 * The shots by the number of the line they begin with. A line with the scene "town", "real" or
 * "end" needs none; one that is given draws over it, and its `seat` moves the camera there.
 */
export type TownPlay = Readonly<Record<number, TownShot>>;

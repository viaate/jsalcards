/**
 * What a story may show on the map besides its school: its own camera, how far the school's roof
 * is off, and what stands on the ground (chickens.ts is the first). why.ts asks it for each frame.
 */
import type { Room } from './hen.ts';

export type Point = readonly [x: number, y: number];

/** What a story's play is made from, once. Places are on the world, 0 to 1. */
export interface Set {
  readonly heart: Point;
  /** The middle of the school's buildings, and the way their long side runs, in degrees. */
  readonly hub: Point;
  readonly axis: number;
  /** A meter on the world. */
  readonly meter: number;
  /** Whether a place is inside the school, and how high its roof is there. */
  readonly within: (at: Point) => boolean;
  readonly roof: (at: Point) => number;
  /** Every school on the map: x and y in turn. */
  readonly schools: Float64Array;
  /** The schools that turn blue at the end: no other light may stand on one of them. */
  readonly closed: readonly Point[];
  /** Where a place is in the picture, in its pixels, once the whole country is in it. */
  readonly country: (at: Point, t: number) => Point;
  /** When the voice says a word: the first that starts so. */
  readonly said: (word: string) => number;
  readonly seconds: number;
}

/** Where the camera stands: `on` is under the picture's place `x`, `y` (CSS pixels). */
export interface Seat {
  readonly on: Point;
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
  readonly pitch: number;
  readonly bearing: number;
}

/** One frame of the map, as a play draws on it. */
export interface Frame {
  readonly t: number;
  readonly g: CanvasRenderingContext2D;
  readonly room: Room;
  /** A place on the world, in the room. */
  readonly ground: (at: Point) => readonly [x: number, y: number];
  /** The room's pixels for one meter. */
  readonly scale: number;
  /** The school's floor, as it lies in the picture. */
  readonly floor: () => Path2D;
  /** The camera's bearing, in radians. */
  readonly bearing: number;
}

export interface Play {
  /** The camera while it is with the story: near the school, or wherever it goes. */
  readonly seat: (t: number) => Seat;
  /** 1 when the roof is off and only the lines of the walls stand. */
  readonly open: (t: number) => number;
  /** 1 when only one lamp is on, and the walls far from the school's point are nearly dark. */
  readonly dim?: (t: number) => number;
  /** How far the light has run through the school: 0 dark, 1 whole. */
  readonly lit: (t: number) => number;
  /** How strong the one point of light on the roof is. */
  readonly point: (t: number) => number;
  /** How much of the school's tag, "Closed", is there. */
  readonly tag: (t: number) => number;
  /** Draws what stands on the map, over the dark behind the words. */
  readonly draw: (frame: Frame) => void;
}

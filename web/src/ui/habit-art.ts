/**
 * The picture of "How cooked are you", in numbers, for the panel (ui/HabitCard.svelte) and the
 * shared picture (ui/habit-card.ts): the app's snow hill at night, five places along its top from
 * "Closes less" to "Closes more", and the icon's snowflake standing on the school's own. The more
 * easily a school closes, the larger the snowflake, the more snow falls and the bluer the night.
 */
import { ARM_REACH, ARM_TURNS, CENTER_LIFT, LONG_ARM, SHORT_ARM } from './share-card-art';
import type { Tier } from '../copy-habit';

export const TIERS: readonly Tier[] = [1, 2, 3, 4, 5];

export interface TierLook {
  /** Where the school stands, as a share of the width. */
  readonly at: number;
  /** The snowflake's arm, as a share of the largest. */
  readonly size: number;
  /** How many flakes fall. */
  readonly falling: number;
  /** The night, from its top to the hill: in the panel, and on the shared picture. */
  readonly night: readonly [string, string];
  readonly sky: readonly [string, string];
  /** The snowflake, and the light around it. */
  readonly flake: string;
  readonly glow: string;
}

const look = (
  at: number,
  size: number,
  falling: number,
  night: readonly [string, string],
  sky: readonly [string, string],
  flake = '#7fd4ff',
  glow = '#7fd4ff',
): TierLook => Object.freeze({ at, size, falling, night, sky, flake, glow });

export const LOOKS: Readonly<Record<Tier, TierLook>> = Object.freeze({
  1: look(0.19, 0.55, 0, ['#040507', '#0b0f17'], ['#030406', '#0b1018']),
  2: look(0.345, 0.66, 10, ['#04070b', '#0a1a29'], ['#04070b', '#0b2134']),
  3: look(0.5, 0.78, 22, ['#050b12', '#0a263c'], ['#050c14', '#0c3452']),
  4: look(0.655, 0.89, 38, ['#061420', '#0b3754'], ['#07243a', '#0f5f93'], '#bfe9ff', '#a5e1ff'),
  5: look(0.81, 1, 60, ['#08202f', '#0d4c74'], ['#0a5b95', '#1791dc'], '#ffffff', '#d8f2ff'),
});

/** The snow, from the hill's top down: the app icon's own. */
export const SNOW = Object.freeze(['#ffffff', '#f3f9fd', '#bdd9ee'] as const);
/** Words on the snow, the quiet ones, the school's own place and the four others. */
export const INK = Object.freeze({
  big: '#0b1b2a',
  small: '#3d566b',
  own: '#0b84cc',
  rest: '#a9c4d8',
});

/** From the snowflake's tip to the hill under it, for an arm of 1. */
export const STANDS = (CENTER_LIFT + ARM_REACH) / ARM_REACH;
/** The band of night between the snowflake's foot and the snow, for an arm of 1. */
export const GAP = 50 / ARM_REACH;
/** Its reach to each side, for an arm of 1. */
export const REACH = 0.97;

/** The hill's height at `x`: its top in the middle, `drop` lower at both edges. */
export function hillAt(x: number, width: number, crest: number, drop: number): number {
  const way = (2 * x) / width - 1;
  return crest + drop * way * way;
}

/** The snowflake's six arms as closed outlines around its middle, for an arm of `r`. */
export function flakeArms(r: number): (readonly [number, number])[][] {
  const s = r / ARM_REACH;
  return ARM_TURNS.map((degrees) => {
    const turn = (degrees * Math.PI) / 180;
    const [cos, sin] = [Math.cos(turn) * s, Math.sin(turn) * s];
    return (Math.abs(degrees) > 90 ? SHORT_ARM : LONG_ARM).map(
      ([x, y]) => [x * cos - y * sin, x * sin + y * cos] as const,
    );
  });
}

/** One falling flake: its place as shares of the sky, its size from 0 to 1. */
export interface Falling {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

/** The same snowfall every time, so two pictures of one school are one picture. */
export function snowfall(count: number): Falling[] {
  let seed = 20_261;
  const next = (): number => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  // Spread by the golden cut across, so no two fall in one place and no gap opens.
  return Array.from({ length: count }, (_, i) => ({
    x: (0.37 + i * 0.618_034 + 0.05 * next()) % 1,
    y: next(),
    size: next(),
  }));
}

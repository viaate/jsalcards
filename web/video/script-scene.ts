/**
 * A place's storm as numbers a story can be held to: how many schools were closed or late at any
 * minute of the picture's clock, in the whole place or in a part of it. Pure math over the story
 * the video draws (story.ts), so what is said is what is seen.
 */
import type { Half } from './script-read.ts';
import { CLOSED, LATE } from './record.ts';
import type { Change, Shown } from './record.ts';

/** Where a school is, in the words a story can use. */
export interface Where {
  /** Its state's postal code. */
  readonly state: string;
  /** The city of the map it is nearest to, within 40 miles, as "Grand Rapids, MI", or null. */
  readonly city: string | null;
  /** How far it is into its state, 0 to 1 from the west and from the south. */
  readonly east: number;
  readonly north: number;
}

/** The day of a place as its video tells it. */
export interface Scene {
  readonly day: string;
  /** "Michigan". */
  readonly name: string;
  readonly states: ReadonlySet<string>;
  /** "ET": the clock on the picture. */
  readonly letters: string;
  /** The lights of the place on that clock, in order; `school` is a place in `where`. */
  readonly changes: readonly Change[];
  readonly where: readonly Where[];
  /** The count the video is about. */
  readonly lead: Shown;
  readonly start: number;
  readonly end: number;
}

/** A part of the place: some states, or the schools around one city. */
export interface Part {
  readonly states?: ReadonlySet<string>;
  readonly city?: string;
  readonly halves?: readonly Half[];
}

/** From where to where the middle of a state goes. */
const MIDDLE = [0.25, 0.75] as const;

export function isIn({ state, city, east, north }: Where, part: Part): boolean {
  if (part.states !== undefined && !part.states.has(state)) return false;
  if (part.city !== undefined && part.city !== city) return false;
  const [low, high] = MIDDLE;
  return (part.halves ?? []).every((half) => {
    if (half === 'north') return north >= 0.5;
    if (half === 'south') return north < 0.5;
    if (half === 'east') return east >= 0.5;
    if (half === 'west') return east < 0.5;
    return north >= low && north <= high && east >= low && east <= high;
  });
}

export interface Count {
  readonly closed: number;
  readonly late: number;
}

/** What the picture shows of `part` with its clock on `minute`. */
export function countAt(scene: Scene, minute: number, part: Part = {}): Count {
  const lit = litAt(scene, minute, part);
  const late = [...lit.values()].filter((status) => status === LATE).length;
  return { closed: lit.size - late, late };
}

/** The schools of `part` lit at `minute`, and as what. */
export function litAt(scene: Scene, minute: number, part: Part = {}): Map<number, Shown> {
  const lit = new Map<number, Shown>();
  for (const change of scene.changes) {
    if (change.minute > minute) break;
    const where = scene.where[change.school];
    if (where === undefined || !isIn(where, part)) continue;
    if (change.status === null) lit.delete(change.school);
    else lit.set(change.school, change.status);
  }
  return lit;
}

/** How the count of `part` runs: its value from each minute on that it changes in. */
export function runOf(
  scene: Scene,
  kind: Shown,
  part: Part = {},
): { readonly minute: number; readonly count: number }[] {
  const lit = new Set<number>();
  const run: { minute: number; count: number }[] = [];
  for (const { school, minute, status } of scene.changes) {
    const where = scene.where[school];
    if (where === undefined || !isIn(where, part)) continue;
    const was = lit.size;
    if (status === kind) lit.add(school);
    else lit.delete(school);
    if (lit.size === was) continue;
    const last = run.at(-1);
    if (last?.minute === minute) run.pop();
    run.push({ minute, count: lit.size });
  }
  return run;
}

/** The first whole minute the picture shows `count` or more of `kind` in, or null. */
export function passedAt(
  run: readonly { readonly minute: number; readonly count: number }[],
  count: number,
): number | null {
  const step = run.find((each) => each.count >= count);
  return step === undefined ? null : Math.ceil(step.minute);
}

export const KINDS = [CLOSED, LATE] as const;

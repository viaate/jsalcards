/**
 * Which places are worth a video of a day, best first, and the table that says so
 * (`npm run video -- --storms <day>`). Pure: make.ts reads the files and makes the videos.
 */
import { EAST, mayTurn } from './day.ts';
import type { Told } from './day.ts';
import type { Place } from './place.ts';
import { minuteOn } from './record.ts';
import { builds } from './story.ts';
import { clockLetters, clockText, dayWords, numberText } from './words.ts';

/** A place with fewer lit schools than this is no storm to a stranger. */
export const LEAST = 100;
/** Two places with this share of their schools in common would make the same video twice. */
export const SAME = 0.6;
/** A state with this many comes before a region it is a part of. */
export const HUNDREDS = 200;
/** The table's most rows; the places after them are named under it. */
export const ROWS = 10;

export interface Pick {
  readonly place: Place;
  readonly told: Told;
}

export interface Picks {
  /** The videos worth making, best first. */
  readonly best: readonly Pick[];
  /** Big enough, but the same schools as the videos `like` it. */
  readonly left: readonly { readonly place: Place; readonly like: readonly Place[] }[];
}

/** A closing is bigger news than a late start: it counts double. */
const worthOf = ({ told: { story } }: Pick): number => story.closed + story.late / 2;

/** The share of all the schools of both that is in both. */
function common(a: readonly number[], b: readonly number[]): number {
  const other = new Set(b);
  const both = a.filter((school) => other.has(school)).length;
  return both / (a.length + b.length - both);
}

/**
 * The places of `all` worth a video. No two show nearly the same schools: a state goes before the
 * country, and the country before a region. So a storm in one state is that state's, one across
 * many is the country's and each big state's, and a region comes in for a storm that is no one
 * state's and not most of the country's.
 */
export function picksOf(all: readonly Pick[]): Picks {
  const big = all
    .filter(({ told }) => told.lit.length >= LEAST && builds(told.story))
    // Of two as big, the smaller place says more exactly where.
    .sort((a, b) => worthOf(b) - worthOf(a) || a.place.states.size - b.place.states.size);
  const isCountry = ({ place }: Pick): boolean => place.slug === 'us';
  const states = big.filter(({ place }) => place.states.size === 1);
  const inStates = new Set(states.flatMap(({ told }) => told.lit));
  const wide: Pick[] = [];
  const left: { place: Place; like: Place[] }[] = [];
  const wider = big.filter(({ place }) => place.states.size > 1);
  for (const one of [...wider.filter(isCountry), ...wider.filter((pick) => !isCountry(pick))]) {
    const { place, told } = one;
    const like = [...states, ...wide].find((pick) => common(told.lit, pick.told.lit) >= SAME);
    const covered = told.lit.filter((school) => inStates.has(school)).length / told.lit.length;
    if (like !== undefined) left.push({ place, like: [like.place] });
    else if (!isCountry(one) && covered >= SAME) {
      const own = states.filter((state) =>
        [...state.place.states].every((s) => place.states.has(s)),
      );
      left.push({ place, like: own.map((state) => state.place) });
    } else wide.push(one);
  }
  // The country first; the rest by worth, but no region before a big state of its own.
  const rank = (one: Pick): number => {
    if (isCountry(one)) return Infinity;
    if (one.place.states.size === 1) return worthOf(one);
    const own = states.filter(
      (state) =>
        state.told.lit.length >= HUNDREDS &&
        [...state.place.states].every((s) => one.place.states.has(s)),
    );
    return Math.min(worthOf(one), ...own.map(worthOf));
  };
  // States stand before regions of the same rank, and the sort keeps them so.
  return { best: [...states, ...wide].sort((a, b) => rank(b) - rank(a)), left };
}

/** How a place's count came to stand where it is: still growing, or whole since when. */
export function growth({ story, clock, now }: Told, final: boolean): string {
  if (!final && now - story.end < 60) {
    const lit = new Set<number>();
    for (const { school, minute, status } of story.changes) {
      if (minute > now - 60) break;
      if (status === null) lit.delete(school);
      else lit.add(school);
    }
    const more = story.closed + story.late - lit.size;
    if (more > 0) return `+${numberText(more)} in the last hour`;
  }
  return `highest at ${clockText(story.end)} ${clockLetters(clock)}`;
}

/** Why a video that is mostly about late starts is better made later in the morning. */
export const WAIT =
  'many late starts still close or go remote until about 9 AM, so it is best made after that';

/** The table, line by line. `country` is the whole country's day, or null with nothing lit. */
export function tableOf(
  day: { readonly day: string; readonly final: boolean; readonly written: Date },
  country: Told | null,
  { best, left }: Picks,
): string[] {
  const lines: string[] = [];
  if (!day.final) {
    const now = minuteOn(day.written, day.day, EAST);
    lines.push(
      `${day.day} is not over yet: this is the record as of ${dayWords(day.day, now)}, ` +
        `${clockText(now)} ET`,
    );
  }
  if (country === null) return [...lines, `${day.day}: no school was closed or late`];
  const { closed, late } = country.story;
  lines.push(
    `${day.day}, United States: ${numberText(closed)} closed, ${numberText(late)} late ` +
      `(${growth(country, day.final)})`,
  );
  if (best.length === 0) {
    return [
      ...lines,
      `no place is worth a video: it takes ${String(LEAST)} schools, and not all in one minute`,
    ];
  }
  const rows = [
    ['', 'place', 'closed', 'late', 'how it grew'],
    ...best
      .slice(0, ROWS)
      .map(({ place, told }, i) => [
        String(i + 1),
        place.slug,
        numberText(told.story.closed),
        numberText(told.story.late),
        growth(told, day.final),
      ]),
  ];
  const wide = [0, 1, 2, 3].map((column) =>
    Math.max(...rows.map((row) => row[column]?.length ?? 0)),
  );
  for (const [n = '', name = '', c = '', l = '', grew = ''] of rows) {
    const [first = 0, second = 0, third = 0, fourth = 0] = wide;
    lines.push(
      `${n.padStart(first)}  ${name.padEnd(second)}  ${c.padStart(third)}  ${l.padStart(fourth)}  ${grew}`,
    );
  }
  const slugs = (picks: readonly Pick[]): string => picks.map(({ place }) => place.slug).join(', ');
  if (best.length > ROWS) {
    lines.push(`and ${String(best.length - ROWS)} more: ${slugs(best.slice(ROWS))}`);
  }
  const waits = best.filter(({ told }) => mayTurn(told, day.final));
  if (waits.length > 0) lines.push(`mostly late starts (${slugs(waits)}): ${WAIT}`);
  if (left.length > 0) {
    const same = left.map(({ place, like: [first, ...more] }) => {
      const those = first === undefined || more.length > 0 ? 'its states' : first.slug;
      return `${place.slug} (${those})`;
    });
    lines.push(`left out, nearly the same schools: ${same.join(', ')}`);
  }
  return lines;
}

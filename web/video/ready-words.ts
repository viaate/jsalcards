/**
 * What a "get ready" video says: fixed sentences filled with the checked facts of ready.json
 * (pipeline/snowlight/social/ready.py), and nothing else. Pure, tested without a voice.
 *
 * The words follow the chance posts' own rules (docs/social.md, "Chance posts"): the number is a
 * chance, never a promise ("will", "likely", "closed"), no amount, no advice but where the National
 * Weather Service's alerts are. Whose number it is stands on the picture (looks/ready.ts).
 *
 * Her last sentence says what Snowlight does that night, true of any evening a video is made on:
 * the closing lists are read around the clock (docs/live.md, "The reader"), and no video is made
 * while closings are not shown (ready.py). It promises no closing and no list of every school.
 */
import { SHORT_NAMES } from './district-names.ts';
import { LONGEST, readScript } from './phrases.ts';
import { wrongSize } from './spoken-voice.ts';
import { ADDRESS, clockLetters } from './words.ts';

export interface Told {
  readonly name: string;
  readonly chance: number;
}

/** One area of ready.json. */
export interface ReadyArea {
  readonly slot: string;
  readonly kind: 's' | 'm' | 'd';
  readonly place: string;
  readonly city: string | null;
  readonly state: string;
  readonly chance: number;
  readonly low: number;
  readonly high: number;
  readonly outcome: 'a snow day' | 'no school';
  readonly coming: 'snow' | 'ice' | 'winter weather';
  readonly cold: boolean;
  readonly heavy: readonly [number, number] | null;
  readonly alert: string | null;
  readonly zone: string;
  readonly schools: readonly (readonly [number, number, number])[];
}

export interface Ready {
  readonly made_up: boolean;
  readonly day: string;
  readonly predictions_at: string;
  readonly until: string;
  readonly places: readonly ReadyArea[];
}

/** The areas in the order they are told: the highest chance first. */
export function inOrder(ready: Ready): ReadyArea[] {
  return [...ready.places].sort((a, b) => b.chance - a.chance || (a.slot < b.slot ? -1 : 1));
}

/**
 * "Fort Wayne area" and "Indiana"; a whole state is its name alone, and a district with a name too
 * long for a caption goes by its short one (district-names.ts).
 */
export function placeNames({ kind, place, state }: ReadyArea): { name: string; state: string } {
  if (kind === 's' || !place.includes(', ')) return { name: place, state: '' };
  // "Washington, D.C. area" holds its own comma.
  if (place.startsWith('Washington, D.C.')) return { name: place, state: '' };
  const short = kind === 'd' ? SHORT_NAMES[place] : undefined;
  return { name: short ?? place.slice(0, place.lastIndexOf(', ')), state };
}

/**
 * Where a district's own words end and what kind it is begins: "for Chula Vista", "Elementary
 * schools". Never before the name's first word: "for" alone is no caption.
 */
const KIND = /(?<=^\S+ .+) (?=(?:Special|Elementary|Union|High|Unified|Community|Public|School) )/;

/**
 * Words too long for one caption over two: a district's name is cut before its kind, any other
 * between the words where the two come out most even.
 */
function captions(words: string): string {
  if (words.length <= LONGEST) return words;
  const longer = (cut: string): number => Math.max(...cut.split(' / ').map(({ length }) => length));
  const own = words.replace(KIND, ' / ');
  if (longer(own) <= LONGEST) return own;
  const spaces = [...words.matchAll(/ /g)].map(({ index }) => index);
  return spaces
    .map((at) => `${words.slice(0, at)} / ${words.slice(at + 1)}`)
    .reduce((best, cut) => (longer(cut) < longer(best) ? cut : best), words);
}

/** "around Fort Wayne, / Indiana", "in Indiana", "for Rockford schools, / Illinois". */
function spokenPlace(area: ReadyArea): string {
  const { name, state } = placeNames(area);
  const bare = name.replace(/ area$/, '');
  const word = { m: 'around', s: 'in', d: 'for' }[area.kind];
  if (state === '') return `${word} ${bare}`;
  const whole = `${word} ${bare}, ${state}`;
  return whole.length < LONGEST ? whole : `${captions(`${word} ${bare},`)} / ${state}`;
}

const hour = (h: number): string => `${String(h % 12 === 0 ? 12 : h % 12)} ${h < 12 ? 'AM' : 'PM'}`;

/** "2 to 6 AM", "10 PM to 3 AM". */
export function hoursText([from, to]: readonly [number, number]): string {
  const [a, b] = [hour(from), hour(to)];
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} to ${b}` : `${a} to ${b}`;
}

/** The one value every area has, or null. */
function shared<T>(areas: readonly ReadyArea[], of: (area: ReadyArea) => T): T | null {
  const [first] = areas;
  if (first === undefined) return null;
  const value = of(first);
  return areas.every((area) => JSON.stringify(of(area)) === JSON.stringify(value)) ? value : null;
}

export interface Weather {
  /** "Snow", "Ice" or "Winter weather": true of every area told. */
  readonly coming: string;
  /** "2 to 6 AM", with the clock's letters. */
  readonly heavy: string | null;
  readonly cold: boolean;
  readonly alert: string | null;
}

/** What is true of every area at once: what differs between them is not said. */
export function weatherOf(areas: readonly ReadyArea[]): Weather {
  const coming = shared(areas, (area) => area.coming) ?? 'winter weather';
  const heavy = shared(areas, ({ heavy: hours, zone }) =>
    hours === null ? null : `${hoursText(hours)} ${clockLetters(zone)}`,
  );
  return {
    coming: `${coming.charAt(0).toUpperCase()}${coming.slice(1)}`,
    heavy: coming === 'snow' ? heavy : null,
    cold: areas.every((area) => area.cold),
    alert: shared(areas, (area) => area.alert),
  };
}

export interface ReadyScript {
  readonly lines: readonly string[];
  /** The line each area is told in, in the order of inOrder. */
  readonly areaLines: readonly number[];
  readonly weatherLine: number;
  /** The hours the weather's line tells (Weather.heavy), or null when it tells none. */
  readonly heavy: string | null;
  /** The last one, which names Snowlight. */
  readonly endLine: number;
}

const tooLong = ({ lines }: ReadyScript): boolean => wrongSize(readScript(lines).text).length > 0;

/**
 * The evening with as many areas as fit: with three of the longest names nothing else may be left
 * to leave out, and then the last one told, the lowest chance, is not in the video at all.
 */
export function thatFit(ready: Ready): Ready {
  const areas = inOrder(ready);
  if (areas.length < 2 || !tooLong(readyScript(ready))) return ready;
  return thatFit({ ...ready, places: areas.slice(0, -1) });
}

/** What is left out when the words are too long, one more each time. The warning never is. */
const LEFT_OUT = ['fingers crossed', 'cold or alerts', 'for closings', 'heaviest hours'] as const;

/**
 * What she says of the evening: all there is to say if a video may be that long, else as little
 * less as fits. Every area, its chance and who decides are always told.
 */
export function readyScript(ready: Ready): ReadyScript {
  const areas = inOrder(ready);
  let script = scriptWithout(areas, new Set());
  for (let left = 1; left <= LEFT_OUT.length; left += 1) {
    if (!tooLong(script)) break;
    script = scriptWithout(areas, new Set(LEFT_OUT.slice(0, left)));
  }
  return script;
}

function scriptWithout(
  areas: readonly ReadyArea[],
  out: ReadonlySet<(typeof LEFT_OUT)[number]>,
): ReadyScript {
  const [first] = areas;
  if (first === undefined) throw new Error('there is no area to tell');
  const one = shared(areas, (area) => area.outcome);
  const hook = one === 'a snow day' ? 'Snow day tomorrow?' : 'No school tomorrow?';
  const percent = (n: number): string => `{${String(n)}%|${String(n)} percent}`;
  const lines: string[] = [];
  const areaLines = areas.map((area, i) => {
    // Areas with snow and areas with ice in one video: each says what its number is the chance of.
    const of = one === null ? ` chance / of ${area.outcome}` : i === 0 ? ' chance' : '';
    // "An 81% chance": eighty is the one number here (50 to 99) that starts with a vowel.
    const a = String(area.chance).startsWith('8') ? 'An ' : 'A ';
    const words = `${i === 0 ? a : ''}${percent(area.chance)}${of} / ${spokenPlace(area)}.`;
    return lines.push(i === 0 ? `${hook} / ${words}` : words) - 1;
  });
  if (areas.length === 1 && first.kind !== 'd') {
    lines.push(
      first.low === first.high
        ? 'Most schools there / have the same chance.'
        : `Most schools there / are between ${String(first.low)} / and ${percent(first.high)}.`,
    );
  }
  const weather = weatherOf(areas);
  const heavy = out.has('heaviest hours') ? null : weather.heavy;
  const hours = heavy?.replace(/ [A-Z]+$/, '');
  const weatherLine =
    lines.push(
      hours === undefined
        ? `${weather.coming} is in the forecast.`
        : `${weather.coming} is in the forecast, / the heaviest from {${hours.replace(' to ', '–')}|${hours}}.`,
    ) - 1;
  // Three areas, each with what its number is the chance of: every word more would be one too many.
  const full = areas.length > 2 && one === null;
  // One of these and no more: there is no time for two of them.
  if (weather.alert !== null) {
    lines.push(`There's ${/^[aeiou]/.test(weather.alert) ? 'an' : 'a'} / ${weather.alert} out.`);
  } else if (!full && !out.has('cold or alerts')) {
    lines.push(
      weather.cold && areas.length < 3
        ? 'It may feel like zero or colder / around 7 AM.'
        : 'For alerts, check / the National Weather Service.',
    );
  }
  if (areas.length < 3 && !out.has('fingers crossed')) {
    lines.push('Each district decides, / so keep your fingers crossed.');
    lines.push('Snowlight checks for closings / all night while you sleep.');
  } else {
    const closings = full || out.has('for closings') ? '' : 'for closings / ';
    lines.push(`Each district decides, / and Snowlight checks ${closings}all night.`);
  }
  const endLine = lines.length - 1;
  return { lines, areaLines, weatherLine, heavy, endLine };
}

/** The post's own words: the same numbers, whose they are, who decides, the address. */
export function readyPost(ready: Ready, clock: string): string {
  const areas = inOrder(ready).map(
    ({ place, chance, outcome }) => `${place}: ${String(chance)}% chance of ${outcome} tomorrow`,
  );
  return [
    ...areas,
    '',
    `Our estimate at ${clock}. Each district decides.`,
    'Alerts: weather.gov',
    '',
    ADDRESS,
  ].join('\n');
}

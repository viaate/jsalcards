/**
 * The words of an "In this town" video: a story's own "inThisTown" block (stories.json), what it may say,
 * its captions of one to three words, and the text that goes under the post. Pure.
 *
 * In a line, `*word*` stands in warm yellow, " / " ends a caption where it should end, and
 * "{85|eighty-five}" shows the first and says the second.
 */
import { MOST_TAGS, cityTag } from './caption.ts';
import { readScript } from './phrases.ts';
import type { Phrase, Script } from './phrases.ts';
import { wrongText } from './spoken-voice.ts';
import { STATES } from '../src/search/states.ts';
import { LEAD } from './town-time.ts';
import type { Line, Scene } from './town-time.ts';

export interface TownLine {
  /** What she says in it, with the marks above. */
  readonly say: string;
  /** The bar its shot is cut to, from 0; a quarter is a beat. */
  readonly bar: number;
  /** What is seen, for whoever draws it. */
  readonly shot?: string;
  /** The story's fact that carries it, or a part of it, word for word; or "deadpan, no claim". */
  readonly fact: string | readonly string[];
  /** What it stands on, where the usual one is not right: the first line the town, the one that is real, the last the end. */
  readonly scene?: Scene;
  /** It goes on in the shot of the line before. */
  readonly stay?: boolean;
  /** The pause before it, in seconds: without it the pauses are shared out evenly. */
  readonly after?: number;
}

export interface Town {
  readonly bars: number;
  /** How fast her take is read, 0.95 to 1 (1 when left out): a little slower fills pauses too long. */
  readonly pace?: number;
  readonly lines: readonly TownLine[];
  /** The words under the post; the hashtags may be left out. */
  readonly caption?: string;
  /** At most five words over the frame of this second: "School closed by / *85* / *chickens*". */
  readonly thumbnail?: { readonly words: string; readonly at: number };
  /** False for a story that ends without the last line all of them share (NIGHT). */
  readonly nightBefore?: boolean;
}

/**
 * The last line of every one of these videos: what Snowlight does. It follows the story's own last
 * sentence, is a take of its own, bought once (town-night.ts), and has the same picture everywhere,
 * which waits for its second, third and fourth caption.
 */
export const NIGHT = {
  say: 'It tells you / the chance / at your school / the *night before*.',
  /** So many bars more than the story's own. */
  bars: 1.5,
  /** Alone she says it quickly: this slow it goes at the pace of the lines before it. */
  pace: 0.85,
  /** So long it is then, in seconds: for a look without her. */
  long: 3.18,
} as const;

/** The part of a story the rules look at (stories.ts). */
interface About {
  readonly key: string;
  readonly school: string;
  readonly town: string;
  readonly state: string;
  readonly date: string;
  readonly how: string;
  readonly facts: readonly { readonly fact: string }[];
}

const BARS = [10, 12];
/** Slower than this, a take sounds slowed. */
const SLOWEST = 0.95;
/** A thumbnail is read in a blink, 180 pixels wide. */
const MOST_THUMB = 5;
/** The most letters she is given: they are paid for one by one. */
export const MOST_LETTERS = 480;

/** How wide a caption may be, in heights of its type (Geist 800). */
const WIDEST = 7.9;
/** How wide a word is, near enough to cut captions by: the page measures it for real. */
const wideOf = (text: string): number =>
  Array.from(text).reduce(
    (sum, letter) =>
      sum + (/[iljft.,'’:;!|1 ]/.test(letter) ? 0.32 : /[mwMW%@]/.test(letter) ? 0.88 : 0.6),
    0,
  );
/** A caption that ends on one of these hangs in the air. */
const HANGS =
  /^(a|an|the|of|to|in|on|at|and|or|but|for|with|by|from|its|it's|is|are|was|their|his|her|my|you|they|we|i|not|no|every|can't)$/i;

const bare = (word: string): string => word.replaceAll('*', '');

/** The words of `line` in captions of one to three: where a thought ends, and never wider than they may be. */
function cutUp(line: string): string {
  return line
    .split(' / ')
    .map((part) => {
      const words = [...part.matchAll(/\{[^{}]+\}\S*|\S+/g)].map(([word]) => word);
      const shown = words.map((word) => bare(word.replace(/^\{([^|]+)\|[^}]*\}/, '$1')));
      /** The best way to cut the words from `at` on, and how bad it is. */
      const best: { cost: number; next: number }[] = [];
      best[words.length] = { cost: 0, next: words.length };
      for (let at = words.length - 1; at >= 0; at--) {
        let found = { cost: Infinity, next: at + 1 };
        for (let next = at + 1; next <= Math.min(words.length, at + 3); next++) {
          const row = shown.slice(at, next);
          const wide = wideOf(row.join(' ').replace(/[.,:;]$/, ''));
          const last = row.at(-1) ?? '';
          // Nothing goes on over a mark.
          if (row.slice(0, -1).some((word) => /[.,?:;]$/.test(word))) break;
          if (wide > WIDEST && row.length > 1) break;
          const cost =
            1 +
            (row.length === 1 && wide < 4 ? (next === words.length ? 1.5 : 1.3) : 0) +
            (HANGS.test(last) && next < words.length ? 1.2 : 0) +
            (best[next]?.cost ?? Infinity);
          if (cost <= found.cost + 1e-9) found = { cost, next };
        }
        best[at] = found;
      }
      const rows: string[] = [];
      for (let at = 0; at < words.length; at = best[at]?.next ?? words.length) {
        rows.push(words.slice(at, best[at]?.next).join(' '));
      }
      return rows.join(' / ');
    })
    .join(' / ');
}

export interface Told {
  /** What the voice says, and the captions. */
  readonly script: Script;
  /** The number of the last spoken word of each line. */
  readonly ends: readonly number[];
  readonly lines: readonly Line[];
  /** Which words of the captions are yellow, each as "caption word". */
  readonly hot: ReadonlySet<string>;
}

/** What a line stands on when it does not say so itself. */
function sceneOf(lines: readonly TownLine[], i: number): Scene {
  const own = lines[i]?.scene;
  if (own !== undefined) return own;
  if (i === 0) return 'town';
  if (i === lines.length - 1) return 'end';
  const real = lines.findIndex(({ say }, k) => k > 0 && REAL.test(bare(say)));
  return i === real ? 'real' : 'play';
}
const REAL = /\b(is|was|are|were) real\b|\breal\b.*\btown\b/i;

export function readTown({ lines }: Pick<Town, 'lines'>): Told {
  const marked = readScript(lines.map(({ say }) => cutUp(say)));
  const hot = new Set<string>();
  // "*sunny days*": every word from the first star to the second.
  let stars = 0;
  const pieces = marked.pieces.map((piece, at) => ({
    ...piece,
    words: piece.words.map((word, i) => {
      const open = stars % 2 === 1;
      stars += word.show.split('*').length - 1;
      if (open || word.show.includes('*')) hot.add(`${String(at)} ${String(i)}`);
      return { ...word, show: bare(word.show) };
    }),
  }));
  if (stars % 2 === 1) throw new Error('a star in the town block has no other end');
  const spoken = marked.spoken.map(bare);
  const ends = lines.map(
    (_, i) =>
      pieces
        .filter(({ line }) => line === i)
        .at(-1)
        ?.words.at(-1)?.last ?? 0,
  );
  return {
    script: { spoken, text: spoken.join(' '), pieces },
    ends,
    hot,
    lines: lines.map(({ bar, stay = false, after }, i) => ({
      bar,
      stay,
      scene: sceneOf(lines, i),
      ...(after === undefined ? {} : { after }),
    })),
  };
}

/** The last line all of them share, as she says it and as it is written. */
export const readNight = (): Pick<Told, 'script' | 'hot'> =>
  readTown({ lines: [{ bar: 0, say: NIGHT.say, fact: 'deadpan, no claim' }] });

/** One caption of the picture: every word with its time. */
export interface Caption {
  readonly line: number;
  readonly from: number;
  /** When it goes: at the next one, at the next cut, or a moment after its last word. */
  readonly to: number;
  readonly words: readonly {
    readonly text: string;
    readonly from: number;
    readonly hot: boolean;
  }[];
}

/** How long the last words of a line stay when nothing comes after them. */
const STAYS = 0.45;

/**
 * The captions of `phrases`: from its own first letter each stands until the next one starts. One
 * goes when its shot does, but for a word she is still saying: she is never heard without it. The
 * first one of a line that starts a moment before its cut waits for its own picture.
 */
export function captionsOf(
  phrases: readonly Phrase[],
  hot: ReadonlySet<string>,
  cuts: readonly number[],
  seconds: number,
): Caption[] {
  const shown = phrases.map((phrase, i) => {
    const { from, line } = phrase;
    const cut = cuts.find((at) => at > from + 1e-6 && at - from <= LEAD + 1e-6);
    const first = i > 0 && phrases[i - 1]?.line !== line;
    return first && cut !== undefined ? { ...phrase, from: cut } : phrase;
  });
  return shown.map(({ line, from, words }, i) => {
    const over = words.at(-1)?.to ?? from;
    const next = shown[i + 1];
    const cut = cuts.find((at) => at > from + 1e-6) ?? seconds;
    const until = Math.max(over, Math.min(over + STAYS, cut));
    return {
      line,
      from,
      to: Math.min(
        seconds,
        next === undefined ? until : next.line === line ? next.from : Math.min(next.from, until),
      ),
      words: words.map((word, k) => ({
        // The marks at the end are hers to hear, not to read.
        text: word.text.replace(/[.,:;]+$/, ''),
        from: word.from,
        hot: hot.has(`${String(i)} ${String(k)}`),
      })),
    };
  });
}

const UNDER_TWENTY =
  `zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen
  sixteen seventeen eighteen nineteen`.split(/\s+/);
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const two = (n: number): string =>
  n < 20
    ? (UNDER_TWENTY[n] ?? '')
    : `${TENS[Math.floor(n / 10) - 2] ?? ''}${n % 10 === 0 ? '' : ` ${UNDER_TWENTY[n % 10] ?? ''}`}`;

/** The ways a year is said: "2013", "twenty thirteen", "two thousand thirteen". */
export function yearSaid(year: number): string[] {
  const [high, low] = [Math.floor(year / 100), year % 100];
  const pair = `${two(high)} ${low === 0 ? 'hundred' : low < 10 ? `oh ${two(low)}` : two(low)}`;
  if (year < 2000) return [String(year), pair];
  const long = `two thousand${low === 0 ? '' : ` ${two(low)}`}`;
  return [String(year), pair, long, long.replace('thousand ', 'thousand and ')];
}

/** Words of schools' names that say nothing of which school it is. */
const COMMON =
  /^(the|and|for|of|at|saint|elementary|middle|junior|senior|high|school|schools|public|district|county|city|area|community|unified|independent|central|academy|isd|cusd|usd)$/;
const wordsIn = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Why this block is not to be told, or an empty list. */
export function wrongTown(tale: About, town: Town): string[] {
  const wrong: string[] = [];
  const bad = (what: string): void => {
    wrong.push(`${tale.key}, town: ${what}`);
  };
  const { bars, lines } = town;
  if (!BARS.includes(bars)) bad('its bars are not 10 or 12');
  const { pace = 1 } = town;
  if (!(pace >= SLOWEST && pace <= 1)) bad(`its pace is not from ${String(SLOWEST)} to 1`);
  if (lines.length < 4) return [...wrong, `${tale.key}, town: it has fewer than four lines`];
  if (lines[0]?.bar !== 0) bad('its first line does not start on bar 0');
  lines.forEach(({ bar, say, fact }, i) => {
    const name = `line ${String(i + 1)}`;
    if (!Number.isInteger(bar * 4) || bar >= bars) bad(`${name} is on no beat: bar ${String(bar)}`);
    if (i > 0 && bar <= (lines[i - 1]?.bar ?? 0)) bad(`${name} is not after the one before`);
    if (/[!—"“”]/.test(say)) bad(`${name} holds a mark no caption has`);
    const all = typeof fact === 'string' ? [fact] : [...fact];
    const known = (one: string): boolean =>
      /^deadpan\b/i.test(one) ||
      (one.trim().length > 11 && tale.facts.some((each) => each.fact.includes(one.trim())));
    if (all.length === 0 || !all.every(known)) {
      bad(`${name} names no fact of the story, word for word, and is not "deadpan, no claim"`);
    }
  });
  let told: Told;
  try {
    told = readTown(town);
  } catch (error) {
    return [...wrong, `${tale.key}, town: ${(error as Error).message}`];
  }
  const { text } = told.script;
  if (!text.startsWith('In this town, ')) bad('its first words are not "In this town,"');
  if (text.length > MOST_LETTERS) {
    bad(`it has ${String(text.length)} letters, more than ${String(MOST_LETTERS)}`);
  }
  // "Snowlight can't predict cats. Only snow days." is one sentence in two breaths.
  wrongText(text.replace(/\. Only ([^.!?]+)\.$/, ', only $1.')).forEach(bad);
  if (/light ?map/i.test(text)) bad('she says the address');
  if (text.includes(readNight().script.text)) bad('it says the line that follows every story');
  const own = new Set(wordsIn(`${tale.town} ${STATES.find(([c]) => c === tale.state)?.[1] ?? ''}`));
  const names = wordsIn(tale.school).filter(
    (word) => word.length > 2 && !COMMON.test(word) && !own.has(word),
  );
  const said = new Set(wordsIn(text));
  if (text.toLowerCase().includes(tale.school.toLowerCase()) || names.some((w) => said.has(w))) {
    bad('she says the name of the school');
  }
  if (tale.how !== 'closed' && /\bclosed\b/i.test(text)) bad('the school did not close');
  const scenes = told.lines.map(({ scene }) => scene);
  if (scenes[0] !== 'town') bad('it does not open on the town');
  if (scenes.at(-1) !== 'end') bad('it does not end on the schools that closed');
  if (scenes.filter((scene) => scene === 'real').length !== 1) {
    bad('no one line says that the town is real');
  }
  const plain = wordsIn(text).join(' ');
  // A name she would say wrong is spelled for her ear: then it is the captions that hold it.
  const shown = wordsIn(
    told.script.pieces.flatMap(({ words }) => words.map(({ show }) => show)).join(' '),
  ).join(' ');
  const name = wordsIn(tale.town).join(' ');
  if (![plain, shown].some((all) => all.includes(name))) bad(`she never says ${tale.town}`);
  if (!yearSaid(Number(tale.date.slice(0, 4))).some((year) => plain.includes(year))) {
    bad(`she never says ${tale.date.slice(0, 4)}`);
  }
  if (town.caption !== undefined) wrongCaption(town.caption).forEach(bad);
  if (town.thumbnail !== undefined && wordsIn(town.thumbnail.words).length > MOST_THUMB) {
    bad(`its thumbnail has more than ${String(MOST_THUMB)} words`);
  }
  return wrong;
}

/** The hashtags every one of these has, after the town's own. */
const TAGS = ['#inthistown', '#school', '#snowday', '#snowlight'];

function wrongCaption(caption: string): string[] {
  const wrong: string[] = [];
  if (!caption.startsWith('In this town, ')) wrong.push('its caption does not start as she does');
  if (!caption.includes('?')) wrong.push('its caption asks nothing');
  if ((caption.match(/#/g) ?? []).length > MOST_TAGS) wrong.push('its caption has too many tags');
  if (/[!—]/.test(caption)) wrong.push('its caption holds a mark we do not write');
  return wrong;
}

/** The text of the caption file: the block's own, with the hashtags it leaves out. */
export function townCaption(
  { town, state }: Pick<About, 'town' | 'state'>,
  caption: string,
): string {
  if (caption.includes('#')) return `${caption.trim()}\n`;
  const place = cityTag({ name: town, state, onMap: true });
  return `${caption.trim()}\n\n${[place, ...TAGS].join(' ')}\n`;
}

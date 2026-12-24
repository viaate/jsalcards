/**
 * The words a voice says over a storm's video, held to the record before they are paid for.
 *
 * Each storm gets its own words, written by someone who has looked at it (`script-cli.ts facts`
 * prints what there is to say). The script is a small JSON file: the text, and its moments, each
 * some words of the text and the time the picture's clock shows as they start:
 *
 *   {"day": "2026-12-15", "place": "michigan", "text": "...",
 *    "moments": [{"words": "right around five A.M.", "at": "5:05 AM"}, ...]}
 *
 * A PM time is the evening before the school day. With `from` beside `at` the words tell a
 * stretch of time: the clock is at `from` as they start and at `at` as they end ("almost seven
 * hours of nothing much", "two hundred more in ten minutes").
 */
import { claimsOf, sentencesOf, tokensOf } from './script-read.ts';
import type { Claim, PlaceName, Span } from './script-read.ts';
import { countAt, litAt } from './script-scene.ts';
import type { Count, Part, Scene } from './script-scene.ts';
import { isDay, LATE } from './record.ts';
import { clockText, numberText, weekdayText } from './words.ts';

export interface Moment {
  readonly words: string;
  readonly at: string;
  readonly from?: string;
}

export interface Script {
  readonly day: string;
  readonly place: string;
  readonly text: string;
  readonly moments: readonly Moment[];
}

/** A moment found in the text, with its times as minutes after the school day's midnight. */
export interface Placed extends Span {
  readonly words: string;
  readonly minute: number;
  readonly since: number | null;
}

/** ElevenLabs is paid by the letter, and a reel is 14 to 19 seconds long. */
export const LETTERS = [200, 330] as const;
/** What Jessica says in a second: 14.1 to 14.6 in four takes of 273 to 287 letters. */
const LETTERS_A_SECOND = 14.2;
const SECONDS = [13.5, 19.5] as const;

/** "Barely anything" is at most this share of all the lights. */
const HARDLY = 0.02;

const HALF_DAY = 720;
const DAY = 1440;

const fail = (what: string): never => {
  throw new Error(`the script does not read: ${what}`);
};

/** The script in `value`, a file's JSON. */
export function readScript(value: unknown): Script {
  if (typeof value !== 'object' || value === null) fail('it is not an object');
  const { day, place, text, moments } = value as Record<string, unknown>;
  if (typeof day !== 'string' || !isDay(day)) return fail('"day" is a day like 2026-12-15');
  if (typeof place !== 'string') return fail('"place" is a place like michigan');
  if (typeof text !== 'string') return fail('"text" is what the voice says');
  if (!Array.isArray(moments) || moments.length === 0) return fail('"moments" is a list');
  return {
    day,
    place,
    text,
    moments: (moments as unknown[]).map((moment, i) => {
      const { words, at, from } = (moment ?? {}) as Record<string, unknown>;
      const isTime = (time: unknown): time is string =>
        typeof time === 'string' && minuteOf(time) !== null;
      if (typeof words !== 'string' || words.trim() === '' || !isTime(at)) {
        return fail(`moment ${String(i + 1)} needs "words" and "at", a time like "5:05 AM"`);
      }
      if (from === undefined) return { words, at };
      return isTime(from)
        ? { words, at, from }
        : fail(`"from" of moment ${String(i + 1)} is a time like "5:05 AM"`);
    }),
  };
}

/** Minutes after the school day's midnight: "5:05 AM" is 305, "8:10 PM" the evening before. */
export function minuteOf(time: string): number | null {
  const found = /^(1[0-2]|[1-9]):([0-5]\d) (AM|PM)$/.exec(time);
  if (found === null) return null;
  const minute = (Number(found[1]) % 12) * 60 + Number(found[2]);
  // Noon is the school day's: a story is told by then.
  if (found[3] === 'AM') return minute;
  return time === '12:00 PM' ? HALF_DAY : minute - HALF_DAY;
}

/** Where each moment stands in the text; one that is not there, or not in order, is null. */
export function placeMoments({
  text,
  moments,
}: Pick<Script, 'text' | 'moments'>): (Placed | null)[] {
  let after = 0;
  return moments.map(({ words, at, from }) => {
    let start = text.indexOf(words, after);
    const letter = (i: number): boolean => /[A-Za-z]/.test(text.charAt(i));
    // Whole words only: "late" is not in "later".
    while (
      start >= 0 &&
      (letter(start - 1) || (letter(start + words.length) && letter(start + words.length - 1)))
    ) {
      start = text.indexOf(words, start + 1);
    }
    if (start < 0) return null;
    after = start + words.length;
    return {
      words,
      from: start,
      to: after,
      minute: minuteOf(at) ?? 0,
      since: from === undefined ? null : minuteOf(from),
    };
  });
}

/** How far the picture's clock may be from the hour she says, in minutes. */
const AROUND_CLOCK = {
  at: [-10, 10],
  around: [-20, 20],
  by: [-30, 5],
  after: [0, 45],
  before: [-45, 0],
} as const;

/** Words of the whole country, which only a video of the whole country may say. */
const COUNTRY = /\b(?:the (?:whole |entire )?(?:country|nation)|nationwide|america)\b/i;
/** The states of a video of the whole country: the 48 its map shows, and D.C. */
const COUNTRYWIDE = 48;

/** What no story says, and why. */
const NEVER: readonly (readonly [RegExp, string])[] = [
  [
    /\b(?:snow ?light(?: ?map)?|web ?sites?|sites?|apps?|dot com|online|links?|bio|url|google|instagram|tiktok|maps?)\b/i,
    'she names no address, site or app: the address is on the picture',
  ],
  [
    /\b(?:free|download|subscribe|sign up|follow (?:us|along|for|me)|check (?:it )?out|look (?:it |that |yours? )?up|visit|click|tap|swipe|share|like and|comment|tell (?:a|your) friends?|join (?:us|in)|brand new|the best)\b/i,
    'she only tells the story: nothing that sounds like an ad',
  ],
  [
    /\b(?:don't|do not|never) (?:forget|miss|drive|go)\b|\b(?:stay (?:safe|tuned|home|warm|inside)|be (?:safe|careful|sure)|make sure|remember to|watch (?:this|out|for|how)|look at|check (?:your|the|if)|find out|see if|see your|let us know|tell us|your|yours)\b/i,
    'she tells viewers nothing to do and does not talk about them',
  ],
  [
    /\b(?:hurt|injur\w*|die[ds]?|dying|dead(?:ly)?|deaths?|kill\w*|crash\w*|accidents?|victims?|hospitals?|ambulances?|emergenc\w*|stranded|trapped|tragi\w*|missing|shoot\w*|shot|guns?|threat\w*|bombs?|fires?|froze|freez\w* to|fear\w*|afraid|scared|scary|terrif\w*|sick|sad(?:ly)?|cry\w*|disaster\w*|devastat\w*|destroy\w*|danger\w*|homeless|hungry)\b/i,
    'nothing sad, and nobody hurt',
  ],
  [
    /\b(?:elementary|academy|academies|high schools?|middle schools?|public schools|charter|isd|usd|school district|districts?|principals?|superintendents?|county|counties)\b/i,
    'no single school or district is named',
  ],
  [
    /\b(?:every|all(?: of)?(?: the)?|most(?: of the)?|half(?: of)?(?: the)?|no) (?:other |single )?schools?\b|\b(?:whole|entire) (?:state|region|country)\b|\bevery(?: single)? (?:state|town|city)\b/i,
    'the record does not say how many stayed open, so no "all", "most", "half" or "no school"',
  ],
  [
    /\b(?:biggest|largest|worst|record|historic|ever|double[ds]?|doubling|triple[ds]?|twice|percent|in years|first time|fastest|highest|hardest|(?:more|fewer|less) than (?:all |any )?(?:the )?(?:others?|rest)|no (?:place|town|city|county) has more|open(?:s|ed)? again|on time)\b/i,
    'the facts do not hold it: say the numbers instead',
  ],
];

/** Causes the record names for very few schools. */
const CAUSES =
  /\b(?:snow\w*|ice|icy|blizzards?|sleet|freezing|flurries|inches|wind\w*|cold|frozen|flood\w*|hurricane|tornado\w*|rain\w*|roads?|plows?|power|outages?|electric\w*|blackouts?|heat\w*|boilers?|flu)\b/i;

/**
 * Everybody or nobody: fine in a sentence of its own ("Everybody goes to bed"), and never true of
 * schools, beside which some always stay open. "All of a sudden", "that looks like all of it" and "the
 * whole night" say nothing of that.
 */
const SWEEPING =
  /\b(?:(?:no|any|every)(?:body|one|thing|where)|no one|none|not a single|every last|the rest of (?:them|the schools)|no (?:kids?|child(?:ren)?|students?)|all of(?! a sudden\b| (?:it|that)[.,!?])|(?:most|half) of(?! (?:it|that)[.,!?]| the (?:time|night|evening|morning|day)\b)|(?:they|schools) all|the (?:whole|entire)(?! (?:time|night|evening|morning|day)\b))\b/i;
const OF_SCHOOL =
  /\b(?:schools?|class(?:es)?|clos\w+|shuts?|cancel\w*|calls?(?: it)? off|called(?: it)? off|open(?:s|ed|ing)?|late|delay\w*)\b/i;

/** "Late", but not "late Monday night" or "by late morning". */
const LATE_WORDS =
  /\b(?:late(?! (?:last|night|evening|morning|afternoon|on|in(?:to)? the|\w+day\b))|delay\w*)\b/i;
const CLOSED_WORDS =
  /\bclos(?:e|ed|es|ing|ings|ure|ures)\b|\bshuts?\b|\bcancel\w*|\bcall(?:s|ed|ing)? (?:(?:it|school|class(?:es)?) )?off\b/i;

export type Kind = 'closed' | 'late' | 'both';

export interface Checked {
  /** What must change before the voice may be paid for. Empty: the script is good. */
  readonly wrong: readonly string[];
  /** What a person still looks at. */
  readonly look: readonly string[];
  readonly placed: readonly Placed[];
  /** The counts the text says, for the picture to be held to once the voice is there. */
  readonly counts: readonly Said[];
  /** And the clock times it says: the minutes the picture may show then. */
  readonly times: readonly SaidTime[];
}

/** Something the text says, true from `low` to `high`, both included. */
export interface SaidTime extends Span {
  readonly words: string;
  readonly low: number;
  readonly high: number;
}

/** A count the text says, and what of. */
export interface Said extends SaidTime {
  readonly kind: Kind;
  readonly part: Part;
  /**
   * Set for a "few" that is the first number she says: people hold it against the big number on the
   * picture, which is of the whole place, until the letter these words end on.
   */
  readonly until?: number;
}

export const totalOf = ({ closed, late }: Count, kind: Kind): number =>
  kind === 'both' ? closed + late : kind === 'late' ? late : closed;

/** 100 for 700, 10 for 650, 1 for 673: what is left out of a number by saying it round. */
const roundness = (value: number): number =>
  value === 0 ? 1 : 10 ** (/0*$/.exec(String(value))?.[0].length ?? 0);

const later = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** The weekday `days` after `day`: "Tuesday", and as a number, 0 for Sunday. */
export const weekdayAfter = (day: string, days: number): string => weekdayText(later(day, days));
const weekdayOf = (day: string, days: number): number =>
  new Date(`${later(day, days)}T00:00:00Z`).getUTCDay();

/** The parts of a scene a name of the text stands for (script-day.ts names them). */
export type Parts = ReadonlyMap<string, Part>;

export function checkScript(
  script: Script,
  scene: Scene,
  names: readonly PlaceName[],
  parts: Parts,
): Checked {
  const wrong: string[] = [];
  const look: string[] = [];
  const { text } = script;
  const quote = ({ from, to }: Span): string => `"${text.slice(from, to)}"`;

  // The text by itself.
  const [least, most] = LETTERS;
  if (text.length < least || text.length > most) {
    wrong.push(
      `it has ${String(text.length)} letters: ${String(least)} to ${String(most)} fit a reel`,
    );
  }
  const seconds = text.length / LETTERS_A_SECOND;
  if (seconds < SECONDS[0] || seconds > SECONDS[1]) {
    wrong.push(`it takes about ${seconds.toFixed(0)} seconds to say: 14 to 19 are right`);
  }
  if (text !== text.trim() || /\s{2}|\n/.test(text)) wrong.push('it has a space too many');
  const odd = /[^A-Za-z .,!?'-]/.exec(text)?.[0];
  if (odd !== undefined) {
    wrong.push(
      /\d/.test(odd)
        ? 'numbers are written as words, so she says them as they are meant'
        : `"${odd}" makes her pause or stumble: only words and . , ! ? ' - are used`,
    );
  }
  if (/-{2}|\.{2}|\s-|-\s/.test(text)) wrong.push('two dots or a loose dash make her pause');
  if (!/[.!?]$/.test(text)) wrong.push('it ends without a full stop');
  const sentences = sentencesOf(text);
  const last = sentences.at(-1) ?? [];
  if (last.length < 3) {
    wrong.push(
      'the last sentence is too short: she would wait before it. Join it to the one before',
    );
  } else if (last.at(-2)?.after !== ' ') {
    wrong.push('a mark before the last word makes her wait there');
  }
  for (const [pattern, why] of NEVER) {
    const found = pattern.exec(text);
    if (found !== null) wrong.push(`"${found[0]}": ${why}`);
  }
  sentences.forEach(([first], i) => {
    const sentence = text.slice(first?.from ?? 0, sentences[i + 1]?.[0]?.from).trim();
    const sweeping = SWEEPING.exec(sentence)?.[0];
    if (sweeping !== undefined && OF_SCHOOL.test(sentence)) {
      wrong.push(
        `"${sweeping}" in "${sentence}": the record does not say how many stayed open. Say the ` +
          `number, or keep "${sweeping}" for a sentence without schools`,
      );
    }
  });
  const cause = CAUSES.exec(text)?.[0];
  if (cause !== undefined) {
    look.push(`"${cause}": the record does not say why schools closed, so be sure it is true`);
  }
  const country = COUNTRY.exec(text)?.[0];
  if (country !== undefined && scene.states.size < COUNTRYWIDE) {
    wrong.push(`"${country}": the picture and its numbers are of ${scene.name} alone`);
  }
  if (/\byou\b/i.test(text)) look.push('"you": she tells a story, and says nothing about viewers');

  // The moments.
  const found = placeMoments(script);
  // A story ends inside a minute, and the clock shows that minute: a moment in it is the end.
  const placed = found
    .filter((moment) => moment !== null)
    .map((moment) =>
      moment.minute === Math.floor(scene.end) ? { ...moment, minute: scene.end } : moment,
    );
  found.forEach((moment, i) => {
    if (moment !== null) return;
    const words = script.moments[i]?.words ?? '';
    wrong.push(
      text.includes(words)
        ? `"${words}" comes before the moment above it in the text: moments go in its order`
        : `"${words}" is not in the text`,
    );
  });
  placed.forEach((moment, i) => {
    const before = placed[i - 1];
    const begins = moment.since ?? moment.minute;
    // A stretch may start where the moment before it left the clock.
    const soonest = (before?.minute ?? -Infinity) + (moment.since === null ? 1 : 0);
    if (before !== undefined && begins < soonest) {
      wrong.push(
        `${quote(moment)} is at ${clockText(begins)}, and the clock was at ` +
          `${clockText(before.minute)} already: it only runs on`,
      );
    }
    if (begins < scene.start || moment.minute > scene.end) {
      wrong.push(
        `${quote(moment)} is at ${clockText(begins < scene.start ? begins : moment.minute)}: ` +
          `the video runs from ` +
          `${clockText(scene.start)} to ${clockText(scene.end)}`,
      );
    }
    if (moment.since !== null && moment.since >= moment.minute) {
      wrong.push(`${quote(moment)} starts after it ends`);
    }
  });

  // What the text says, each against the record at its moment.
  const claims = claimsOf(text, names);
  const counts: Said[] = [];
  const times: SaidTime[] = [];
  /** The minute after midnight each clock time she says stands for. */
  const hours = new Map<Claim, number>();
  /** Which sentence the letter `at` stands in. */
  const sentenceAt = (at: number): number =>
    sentences.findLastIndex(([first]) => (first?.from ?? 0) <= at);
  /** Whether a day or a part of one that she names is what the clock shows at `minute`. */
  const isThen = (claim: Claim & { readonly is: 'part' }, minute: number): boolean => {
    // Minutes count from the school day's midnight; people watch on the day after it.
    const midnights =
      claim.day === 'after'
        ? [DAY]
        : claim.day === null || claim.day === 'school'
          ? [0]
          : [-1, 0, 1]
              .filter((days) => weekdayOf(script.day, days) === claim.day)
              .map((days) => days * DAY);
    return midnights.some((from) => minute >= from + claim.low && minute <= from + claim.high);
  };
  /**
   * A number is heard with the time named before it in its sentence, also when the two are two
   * moments: "Monday night, six hundred closed" says six hundred on Monday night.
   */
  const holdToTime = (count: Claim, minute: number): void => {
    const time = claims.findLast(
      (claim) =>
        (claim.is === 'clock' || claim.is === 'part') &&
        claim.to <= count.from &&
        sentenceAt(claim.from) === sentenceAt(count.from),
    );
    if (time === undefined) return;
    // With another number in between, that one has the time: this one a person looks at.
    const nearer = claims.some(
      ({ is, from, to }) =>
        (is === 'count' || is === 'some') && from >= time.to && to <= count.from,
    );
    const refuse = nearer ? look : wrong;
    const heard = `${quote(count)} is heard with ${quote(time)}, and it is of ${clockText(minute)}`;
    if (time.is === 'part' && !isThen(time, minute)) {
      refuse.push(`${heard}: make two sentences of it, or name the time it is true at`);
    }
    const hour = hours.get(time);
    if (time.is !== 'clock' || hour === undefined) return;
    const [low, high] = AROUND_CLOCK[time.how];
    if ((time.how === 'by' || time.how === 'before') && minute > hour + high) {
      refuse.push(`${heard}: make two sentences of it, or name the time it is true at`);
    } else if (time.how !== 'after' && (minute < hour + low || minute > hour + high)) {
      look.push(`${heard}: be sure nobody takes it for the number of that time`);
    }
  };
  const partOf = (claim: Claim): Part | null => {
    if (claim.is !== 'place') return null;
    const part = parts.get(claim.place.key);
    return part === undefined ? null : { ...part, halves: claim.halves };
  };
  for (const claim of claims) {
    if (claim.is === 'wrong') {
      wrong.push(`${quote(claim)}: ${claim.why}`);
      continue;
    }
    if (claim.is === 'look') {
      look.push(`${quote(claim)}: ${claim.why}`);
      continue;
    }
    const moment = placed.find(({ from, to }) => claim.from >= from && claim.to <= to);
    if (moment === undefined) {
      // The place the whole picture is of is true at any time.
      if (claim.is === 'place' && isWhole(partOf(claim), scene)) continue;
      if (claim.is === 'still' && claim.how === 'asleep') continue;
      wrong.push(`${quote(claim)} is in no moment, so nothing says when it is true`);
      continue;
    }
    const { minute, since } = moment;
    /** The minute the clock shows, for the end of a story comes inside one. */
    const shown = Math.floor(minute);
    const inside = claims.filter(({ from, to }) => from >= moment.from && to <= moment.to);
    const at = clockText(minute);
    switch (claim.is) {
      case 'clock': {
        const [low, high] = AROUND_CLOCK[claim.how];
        const said = [claim.minute, claim.minute - HALF_DAY, claim.minute + HALF_DAY]
          .filter((_, i) => claim.half === null || i === (claim.half === 'am' ? 0 : 1))
          .find((each) => shown - each >= low && shown - each <= high);
        if (said === undefined) {
          wrong.push(`${quote(claim)}, and the picture's clock is at ${at}`);
        } else {
          const { from, to } = claim;
          hours.set(claim, said);
          times.push({ from, to, words: quote(claim), low: said + low, high: said + high });
        }
        break;
      }
      case 'part': {
        if (!isThen(claim, shown)) {
          const eve = minute < 0;
          const right = eve
            ? `${weekdayAfter(script.day, -1)}, the day before the schools closed`
            : `${weekdayAfter(script.day, 0)}, the day the schools closed`;
          wrong.push(
            `${quote(claim)}: the picture shows ${at} on ${right}, and people hear it on ` +
              `${weekdayAfter(script.day, 1)} morning`,
          );
        }
        break;
      }
      case 'span': {
        const real = since === null ? null : shown - since;
        if (real === null) {
          wrong.push(`${quote(claim)}: give the moment a "from", the time it starts at`);
        } else if (
          Math.abs(real - claim.minutes) > claim.minutes * 0.1 ||
          (claim.more && real < claim.minutes)
        ) {
          wrong.push(`${quote(claim)}: from its "from" to its "at" are ${String(real)} minutes`);
        }
        break;
      }
      case 'still': {
        if (since === null) {
          if (claim.how === 'asleep') break;
          wrong.push(`${quote(claim)}: give the moment a "from", the time the quiet starts at`);
          break;
        }
        const came = scene.changes.filter(
          (change) => change.status !== null && change.minute > since && change.minute <= minute,
        ).length;
        const whole = countAt(scene, scene.end);
        if (came > (claim.how === 'nothing' ? 0 : HARDLY * (whole.closed + whole.late))) {
          wrong.push(
            `${quote(claim)}: ${numberText(came)} came on from ${clockText(since)} to ${at}`,
          );
        }
        break;
      }
      case 'place': {
        const part = partOf(claim);
        if (['New York', 'Washington'].includes(claim.place.name)) {
          look.push(`${quote(claim)} sounds like the city: say "${claim.place.name} State"`);
        }
        if (part === null) {
          wrong.push(`${quote(claim)} is not in the picture's count, which is ${scene.name} alone`);
          break;
        }
        const there = countAt(scene, minute, part);
        if (there.closed + there.late === 0) {
          wrong.push(`${quote(claim)}: no school there was closed or late by ${at}`);
          break;
        }
        const share = /\bmostly\b[^.!?,]*$/i.test(text.slice(0, claim.from));
        const everywhere = countAt(scene, minute);
        if (share && 2 * (there.closed + there.late) < everywhere.closed + everywhere.late) {
          wrong.push(
            `mostly ${quote(claim)}: ${numberText(there.closed + there.late)} of ` +
              `${numberText(everywhere.closed + everywhere.late)} are there at ${at}`,
          );
        }
        if (/\b(?:more|fewer|less) than $/i.test(text.slice(0, claim.from))) {
          wrong.push(`${quote(claim)}: say the numbers, not which place has more`);
        }
        // A number says it already.
        if (inside.some(({ is }) => is === 'count' || is === 'some')) break;
        if (LATE_WORDS.test(moment.words) && there.late <= there.closed) {
          wrong.push(
            `${quote(claim)} starts late: at ${at} ${numberText(there.closed)} are closed there ` +
              `and ${numberText(there.late)} late`,
          );
        } else if (CLOSED_WORDS.test(moment.words) && there.closed === 0) {
          wrong.push(`${quote(claim)}: none is closed there at ${at}, only late`);
        }
        const before = litAt(scene, minute - 30, part);
        const now = litAt(scene, Math.min(minute + 30, scene.end), part);
        if ([...now].every(([school, status]) => before.get(school) === status)) {
          look.push(`${quote(claim)}: nothing changes there within half an hour of ${at}`);
        }
        break;
      }
      case 'some':
      case 'count': {
        const places = inside.filter(({ is }) => is === 'place');
        if (places.length > 1) {
          wrong.push(`${quote(moment)} has a number and two places: make two moments of it`);
          break;
        }
        const named = places[0];
        const part = named === undefined ? {} : partOf(named);
        if (part === null) break;
        holdToTime(claim, shown);
        const kind = kindOf(text, claim, moment, scene);
        const now = totalOf(countAt(scene, minute, part), kind);
        const said = kind === 'both' ? 'closed or late' : kind;
        const where = named === undefined ? '' : ` in ${text.slice(named.from, named.to)}`;
        const truth = `the picture shows ${numberText(now)} ${said}${where} at ${at}`;
        if (claim.is === 'some') {
          const first = !claims.some(
            (other) => (other.is === 'count' || other.is === 'some') && other.from < claim.from,
          );
          const all = totalOf(countAt(scene, minute), kind);
          if (now < claim.low || now > claim.high) wrong.push(`${quote(claim)}: ${truth}`);
          else if (first && all > claim.high) {
            wrong.push(
              `${quote(claim)}: ${truth}, but the big number on it, all of ${scene.name}, is ` +
                `${numberText(all)}: say it at an earlier time, or say another thing first`,
            );
          } else {
            const until = first ? { until: moment.to } : {};
            counts.push({ ...claim, words: quote(claim), kind, part, ...until });
          }
          break;
        }
        const { value, how } = claim;
        if (how === 'added' || how === 'another') {
          if (since === null) {
            wrong.push(`${quote(claim)} more: give the moment a "from", the time it starts at`);
            break;
          }
          const more = now - totalOf(countAt(scene, since, part), kind);
          if (more < value || more >= value + roundness(value)) {
            wrong.push(
              `${quote(claim)} more: from ${clockText(since)} to ${at} it was ${numberText(more)}`,
            );
          }
          break;
        }
        // Seven hundred is 700 to 799, "more than" starts at 701; 673 is only 673.
        const step = roundness(value);
        const low = how === 'more' ? value + 1 : value;
        const high =
          how === 'exact' ? value : value + (how === 'plain' ? Math.min(step, 100) : step) - 1;
        // More than six is any number up to twelve.
        const top =
          how === 'more' || how === 'least' ? Math.max(high, Math.floor(value * 1.2)) : high;
        if (now < low) wrong.push(`${quote(claim)}: ${truth}, not so many yet`);
        else if (now > top) wrong.push(`${quote(claim)}: ${truth}, so it says too little`);
        else {
          counts.push({
            from: claim.from,
            to: claim.to,
            words: quote(claim),
            kind,
            part,
            low,
            high: top,
          });
        }
        break;
      }
    }
  }

  // A place just named, and then a number that is the whole picture's: it can be misheard.
  for (const count of counts) {
    if (count.part.states !== undefined || count.part.city !== undefined) continue;
    const before = claims.findLast((claim) => claim.is === 'place' && claim.to <= count.from);
    const part = before === undefined ? null : partOf(before);
    const moment = placed.find(({ from, to }) => count.from >= from && count.to <= to);
    if (before === undefined || part === null || moment === undefined) continue;
    const there = totalOf(countAt(scene, moment.minute, part), count.kind);
    if (there >= count.low) continue;
    const line =
      `${count.words} comes after ${quote(before)}, where it is ${numberText(there)}: ` +
      `it is the number of ${scene.name}`;
    // In one sentence the two are one statement, and a false one.
    if (sentenceAt(before.from) !== sentenceAt(count.from)) look.push(line);
    else wrong.push(`${line}, so say "across ${scene.name}" right after it`);
  }
  if (tokensOf(text).length > 0 && placed.length > 0 && placed.at(-1)?.minute === scene.end) {
    look.push('the last moment is the end of the story, so the clock stands still from there on');
  }
  return { wrong, look, placed, counts, times };
}

const isWhole = (part: Part | null, { states }: Scene): boolean =>
  part?.states !== undefined &&
  (part.halves ?? []).length === 0 &&
  part.states.size === states.size &&
  [...states].every((state) => part.states?.has(state));

/** Whether a number is of closed schools or late ones: the word that comes next, else before. */
function kindOf(text: string, claim: Span, moment: Placed, scene: Scene): Kind {
  const after = text.slice(claim.to, moment.to);
  if (/\bclosed or (?:\w+ )?late\b|\blate or closed\b/i.test(after)) return 'both';
  const near = (part: string, first: boolean): Kind | null => {
    const at = [CLOSED_WORDS, LATE_WORDS].map((pattern) => {
      const places = [...part.matchAll(new RegExp(pattern, 'gi'))].map(({ index }) => index);
      return first ? places[0] : places.at(-1);
    });
    const [closed, late] = at;
    if (closed === undefined && late === undefined) return null;
    if (closed === undefined) return 'late';
    if (late === undefined) return 'closed';
    return closed < late === first ? 'closed' : 'late';
  };
  return (
    near(after, true) ??
    near(text.slice(moment.from, claim.from), false) ??
    (scene.lead === LATE ? 'late' : 'closed')
  );
}

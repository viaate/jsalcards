/**
 * What the words of a storm's story claim: every number, clock time, day and place in them, and
 * where in the text each stands. Pure reading: script-check.ts holds the claims to the record.
 */

/** A part of the text, by its characters. */
export interface Span {
  readonly from: number;
  readonly to: number;
}

/** What a place name in the text stands for. */
export interface PlaceName {
  readonly name: string;
  /** The key script-scene.ts counts it by. */
  readonly key: string;
}

/** The half of a state a direction names, or its middle. */
export type Half = 'north' | 'south' | 'east' | 'west' | 'central';

export type Claim = Span &
  (
    | {
        readonly is: 'count';
        readonly value: number;
        /** "five hundred", "exactly", "more than", "at least", "two hundred more", "another ten". */
        readonly how: 'plain' | 'exact' | 'more' | 'least' | 'added' | 'another';
      }
    /** "a few": from `low` to `high` schools. */
    | { readonly is: 'some'; readonly low: number; readonly high: number }
    | {
        readonly is: 'clock';
        /** Minutes after midnight, or after noon with `half` "pm"; null when it does not say. */
        readonly minute: number;
        readonly half: 'am' | 'pm' | null;
        readonly how: 'at' | 'around' | 'by' | 'after' | 'before';
      }
    | {
        readonly is: 'part';
        /** 0 for Sunday, "after" for the day after the school day, null for the story's own. */
        readonly day: number | 'school' | 'after' | null;
        /** Minutes from that day's midnight. */
        readonly low: number;
        readonly high: number;
      }
    /** "in twenty minutes", "for five hours". */
    | {
        readonly is: 'span';
        readonly minutes: number;
        /** "More than an hour" is no minute less than one. */
        readonly more: boolean;
      }
    /** "Nothing", "barely anything", or a place that sleeps: a manner of speaking, or a stretch. */
    | { readonly is: 'still'; readonly how: 'nothing' | 'hardly' | 'asleep' }
    | { readonly is: 'place'; readonly place: PlaceName; readonly halves: readonly Half[] }
    /** Something no story may say; `why` is what to do about it. */
    | { readonly is: 'wrong'; readonly why: string }
    | { readonly is: 'look'; readonly why: string }
  );

interface Token extends Span {
  /** In small letters, without its 's. */
  readonly word: string;
  readonly capital: boolean;
  /** Whether a sentence starts with it. */
  readonly opens: boolean;
  /** What stands between it and the next one. */
  readonly after: string;
}

/** The words a sentence may start with. Any other must be a place, or it could be a school's name. */
const OPENERS = new Set(
  `a about across after again all almost along already also an and another anyone anything around as at away
  back barely because before behind bigger boom both but by close closed come could dead did do does down each
  early eight eighteen eighty eleven even eventually everybody everyone everything everywhere exactly
  fast few fifteen fifty finally first five for forty four fourteen from funny gone good guess half
  he her here his hours how however hundreds i if in inside instead into it it's its just
  last late later less like literally long lots many maybe meanwhile mid midnight minutes more morning most
  mostly much my nearly neither never next night nine nineteen ninety no nobody none noon nope not
  nothing now of off ok okay on once one only or other our out over overnight pretty quiet quietly
  right same school schools second seven seventeen seventy she silence six sixteen sixty slowly
  so some somebody someone something soon still suddenly ten than that that's the their them then there
  there's these they they're thirteen thirty this those thousands three through till too twelve twenty two
  under until up very wait was we well were what what's when where which while who why with within without
  yeah yep yes yet zero`.split(/\s+/),
);

export function tokensOf(text: string): Token[] {
  const found = [...text.matchAll(/\b[AP]\.\s?M\.|\bD\.C\.|[A-Za-z]+(?:'[A-Za-z]+)*/g)];
  let opens = true;
  return found.map((match, i) => {
    const raw = match[0];
    const from = match.index;
    const to = from + raw.length;
    const next = found[i + 1];
    const after = text.slice(to, next?.index ?? text.length);
    const word = /^[AP]\.?\s?M\.?$/.test(raw)
      ? raw.replaceAll(/[.\s]/g, '').toLowerCase()
      : raw.replaceAll('.', '').replace(/'s$/, '').toLowerCase();
    const token = { word, from, to, capital: /^[A-Z]/.test(raw), opens, after };
    // "A.M." has its own full stop: a sentence ends there when the next word starts one.
    const half = raw.endsWith('.') && next !== undefined;
    opens =
      (/[.!?]/.test(after) && word !== 'st') ||
      (half && /^[A-Z]/.test(next[0]) && OPENERS.has(next[0].toLowerCase()));
    return token;
  });
}

/** The sentences of `text`, each as its words. */
export function sentencesOf(text: string): Token[][] {
  const sentences: Token[][] = [];
  for (const token of tokensOf(text)) {
    if (token.opens) sentences.push([token]);
    else sentences.at(-1)?.push(token);
  }
  return sentences;
}

/** What makes her wait at the end of `text`. */
export function endingOf(text: string): string[] {
  const last = sentencesOf(text).at(-1) ?? [];
  if (last.length < 3) {
    return ['the last sentence is too short: she would wait before it. Join it to the one before'];
  }
  return last.at(-2)?.after === ' ' ? [] : ['a mark before the last word makes her wait there'];
}

const SMALL =
  `zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen
  sixteen seventeen eighteen nineteen`.split(/\s+/);
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');

/** The number the tokens from `at` on say, and the first token after it; null when none does. */
export function numberAt(
  tokens: readonly Token[],
  at: number,
): { value: number; next: number } | null {
  let i = at;
  /** The word at `i`, when nothing but a space or a hyphen stands before it. */
  const word = (): string =>
    i === at || /^[\s-]*$/.test(tokens[i - 1]?.after ?? '') ? (tokens[i]?.word ?? '') : '';
  const belowHundred = (): number | null => {
    const small = SMALL.indexOf(word());
    if (small >= 0) {
      i++;
      return small;
    }
    const ten = TENS.indexOf(word());
    if (ten < 0) return null;
    i++;
    const unit = SMALL.indexOf(word());
    if (unit < 1 || unit > 9) return (ten + 2) * 10;
    i++;
    return (ten + 2) * 10 + unit;
  };
  /** "and fifty" after a hundred or a thousand; the "and" is another word's when no number follows. */
  const rest = (read: () => number | null): number => {
    const back = i;
    if (word() === 'and') i++;
    const more = read();
    if (more === null || more === 0) i = back;
    return more ?? 0;
  };
  const belowThousand = (): number | null => {
    let value: number | null;
    if (word() === 'a' && ['hundred', 'thousand'].includes(tokens[i + 1]?.word ?? '')) {
      i++;
      value = 1;
    } else value = belowHundred();
    if (value === null || word() !== 'hundred') return value;
    i++;
    return value * 100 + rest(belowHundred);
  };
  const first = belowThousand();
  if (first === null) return null;
  if (word() !== 'thousand') return { value: first, next: i };
  i++;
  return { value: first * 1000 + rest(belowThousand), next: i };
}

const SOME: Readonly<Record<string, readonly [number, number]>> = {
  couple: [2, 2],
  few: [2, 15],
  handful: [2, 10],
  several: [3, 15],
  dozen: [12, 12],
  dozens: [24, 99],
  hundreds: [200, 1999],
  thousands: [2000, Infinity],
};

const STILL: Readonly<Record<string, 'nothing' | 'hardly' | 'asleep'>> = {
  nothing: 'nothing',
  silence: 'nothing',
  barely: 'hardly',
  hardly: 'hardly',
  quiet: 'hardly',
  sleep: 'asleep',
  sleeps: 'asleep',
  asleep: 'asleep',
};

const WEEKDAYS = 'sunday monday tuesday wednesday thursday friday saturday'.split(' ');

/** Parts of a named day, in minutes from its midnight. A night goes on until four. */
const OF_A_DAY: Readonly<Record<string, readonly [number, number]>> = {
  morning: [0, 720],
  afternoon: [720, 1080],
  evening: [1020, 1320],
  night: [1080, 1680],
};
/** The same words alone: the story's own evening and night, from the school day's midnight. */
const ALONE: Readonly<Record<string, readonly [number, number]>> = {
  morning: [240, 720],
  afternoon: [-720, -360],
  evening: [-420, -120],
  night: [-360, 360],
  overnight: [-180, 360],
  bedtime: [-240, 0],
  midnight: [-20, 20],
  dawn: [330, 480],
  sunrise: [390, 510],
  sunup: [390, 510],
  noon: [690, 720],
};
const MID_MORNING = [510, 660] as const;
/** "Before dawn" ends where the first light may be, in the middle of winter. */
const BEFORE_LIGHT: Readonly<Record<string, number>> = { dawn: 420, sunrise: 450, sunup: 450 };
/** "After midnight" goes on until people get up. */
const AFTER_MIDNIGHT = [0, 300] as const;

const BEFORE_CLOCK: Readonly<Record<string, 'at' | 'around' | 'by' | 'after' | 'before'>> = {
  at: 'at',
  around: 'around',
  about: 'around',
  by: 'by',
  until: 'by',
  till: 'by',
  after: 'after',
  past: 'after',
  before: 'before',
};

/** What may not be counted: the map shows schools, so nothing else can be true for sure. */
const NOT_SCHOOLS =
  /^(?:kids?|students?|child|children|families|people|teachers?|buses|districts?|count(?:y|ies)|states?|cit(?:y|ies)|towns?|inch|inches|feet|foot|degrees|miles?|percent|days?|weeks?|years?)$/;

/** What follows a number of schools, and no clock time. */
const OF_SCHOOLS =
  /^(?:schools?|closed|closings?|late|delay\w*|more|are|were|have|had|start\w*|hours?|minutes)$/;

/** Words after which a number says nothing more about what it counts. */
const COUNT_IS_OVER =
  /^(?:schools?|closed|closings?|late|delay\w*|start\w*|are|were|have|had|in|on|by|at|and|or|of|for|before|after|around|across|now|then|already)$/;
const PLACES = /^(?:schools?|towns?|cit(?:y|ies)|places?)$/;
/** "Six hundred schools stay open" is what the record does not say; "open late" it does. */
const STAY_OPEN =
  /^ (?:more )?(?:schools? )?(?:(?:are|were|still|stay|stays|stayed|staying|remain\w*) )*open\b(?! (?:\w+ ){0,3}late\b)/i;

const NUMBER_ITSELF = 'say the number itself';

const HALVES: Readonly<Record<string, readonly Half[]>> = {
  ...Object.fromEntries(
    (['north', 'south', 'east', 'west'] as const).flatMap((side) => [
      [side, [side]],
      [`${side}ern`, [side]],
    ]),
  ),
  ...Object.fromEntries(
    (['north', 'south'] as const).flatMap((up) =>
      (['east', 'west'] as const).flatMap((across) => [
        [`${up}${across}`, [up, across]],
        [`${up}${across}ern`, [up, across]],
      ]),
    ),
  ),
  central: ['central'],
};

/** Every claim of `text`, in its order. `places` are the names the map knows, any order. */
export function claimsOf(text: string, places: readonly PlaceName[]): Claim[] {
  const tokens = tokensOf(text);
  const claims: Claim[] = [];
  const names = places
    .map((place) => ({ place, words: tokensOf(place.name).map(({ word }) => word) }))
    .sort((a, b) => b.words.length - a.words.length);
  const word = (i: number): string => tokens[i]?.word ?? '';
  const span = (from: number, to: number): Span => ({
    from: tokens[from]?.from ?? 0,
    to: tokens[to]?.to ?? text.length,
  });

  /** "More than" or "over" before token `i`. */
  const isMore = (i: number): boolean =>
    `${word(i - 2)} ${word(i - 1)}` === 'more than' || ['over', 'past'].includes(word(i - 1));
  const andAHalf = (i: number): boolean =>
    word(i) === 'and' && word(i + 1) === 'a' && word(i + 2) === 'half';

  /** Reads what starts at token `i`; answers with the first one after it. */
  const read = (i: number): number => {
    const here = tokens[i];
    if (here === undefined) return i + 1;

    // A place, with the side of it that stands before its name.
    const named = names.find(({ words }) =>
      words.every((each, k) => {
        const token = tokens[i + k];
        // Joined by a space, "St." or a comma ("Washington, D.C."), and never small letters.
        const joined = k === 0 || /^[.,]?\s$/.test(tokens[i + k - 1]?.after ?? '');
        return token?.word === each && token.capital && joined;
      }),
    );
    const side = HALVES[here.word];
    if (named !== undefined) {
      const last = i + named.words.length - 1;
      claims.push({ is: 'place', place: named.place, halves: [], ...span(i, last) });
      return last + 1;
    }
    if (side !== undefined) {
      const before = claims.length;
      const next = read(i + 1);
      const place = claims[before];
      if (place?.is === 'place' && place.halves.length === 0) {
        claims[before] = { ...place, halves: side, from: here.from };
        return next;
      }
      claims.splice(before);
      claims.push({
        is: 'look',
        why: 'a direction is only checked right before a state, as in "southern Michigan"',
        ...span(i, i),
      });
      return i + 1;
    }

    // Days and their parts.
    const weekday = WEEKDAYS.indexOf(here.word);
    const partAfter = OF_A_DAY[word(i + 1)];
    if (weekday >= 0 || here.word === 'yesterday') {
      const day = weekday >= 0 ? weekday : 'school';
      const last = partAfter === undefined ? i : i + 1;
      const [low, high] = partAfter ?? [0, 1440];
      claims.push({ is: 'part', day, low, high, ...span(i, last) });
      return last + 1;
    }
    if (here.word === 'last' && partAfter !== undefined) {
      const [low, high] = partAfter;
      claims.push({ is: 'part', day: 'school', low, high, ...span(i, i + 1) });
      return i + 2;
    }
    if (here.word === 'tonight' || here.word === 'today' || here.word === 'tomorrow') {
      const [low, high] = here.word === 'tonight' ? [1080, 1680] : [0, 1440];
      claims.push({ is: 'part', day: 'after', low, high, ...span(i, i) });
      return i + 1;
    }
    if (here.word === 'this' && partAfter !== undefined) {
      const [low, high] = partAfter;
      claims.push({ is: 'part', day: 'after', low, high, ...span(i, i + 1) });
      return i + 2;
    }
    if (here.word === 'mid' && word(i + 1) === 'morning') {
      const [low, high] = MID_MORNING;
      claims.push({ is: 'part', day: null, low, high, ...span(i, i + 1) });
      return i + 2;
    }
    const alone = ALONE[here.word];
    if (alone !== undefined) {
      const before = word(i - 1);
      let [low, high] = alone;
      // "Before dawn" is any time of the small hours.
      if (before === 'before') {
        low = Math.min(0, high - 360);
        high = BEFORE_LIGHT[here.word] ?? high;
      } else if (here.word === 'midnight' && ['after', 'past'].includes(before)) {
        [low, high] = AFTER_MIDNIGHT;
      }
      const from = ['before', 'after', 'past'].includes(before) ? i - 1 : i;
      claims.push({ is: 'part', day: null, low, high, ...span(from, i) });
      return i + 1;
    }

    // Numbers: a clock time, a stretch of time, or a count of schools. "Not even five" is before it.
    const notYet = word(i - 1) === 'even' && word(i - 2) === 'not';
    const how = notYet ? 'before' : BEFORE_CLOCK[word(i - 1)];
    const past = here.word === 'half' || here.word === 'quarter';
    if (past && ['past', 'to'].includes(word(i + 1))) {
      const hour = numberAt(tokens, i + 2);
      if (hour !== null && hour.value >= 1 && hour.value <= 12) {
        const part = here.word === 'half' ? 30 : 15;
        const minute = (hour.value % 12) * 60 + (word(i + 1) === 'past' ? part : -part);
        const half = halfAt(hour.next);
        claims.push({
          is: 'clock',
          minute,
          half: half.half,
          how: how ?? 'at',
          ...span(i, half.next - 1),
        });
        return half.next;
      }
    }
    if (here.word === 'hour' || here.word === 'hours' || here.word === 'minutes') {
      const before = tokens[i - 1]?.word ?? '';
      const halfHour = before === 'an' && word(i - 2) === 'half';
      if (here.word === 'hour' && ['an', 'one', 'the'].includes(before)) {
        const first = halfHour ? i - 2 : i - 1;
        const last = andAHalf(i + 1) && !halfHour ? i + 3 : i;
        claims.push({
          is: 'span',
          minutes: halfHour ? 30 : last > i ? 90 : 60,
          more: isMore(first),
          ...span(first, last),
        });
        return last + 1;
      }
      return i + 1;
    }
    const number = numberAt(tokens, i);
    // "One by one".
    if (here.word === 'one' && how === 'by' && word(i - 2) === 'one') return i + 1;
    if (number !== null) return readNumber(i, number, how);
    const some = SOME[here.word];
    if (some !== undefined && ['hundred', 'dozen', 'thousand'].includes(word(i + 1))) {
      claims.push({ is: 'wrong', why: NUMBER_ITSELF, ...span(i, i + 1) });
      return i + 2;
    }
    const unit = word(i + 1) === 'of' ? i + 2 : i + 1;
    if (some !== undefined && ['hours', 'minutes'].includes(word(unit))) {
      claims.push({
        is: 'look',
        why: 'nothing checks how long that is: look at the clock around it',
        ...span(i, unit),
      });
      return unit + 1;
    }
    if (some !== undefined && !(here.word === 'few' && word(i - 1) === 'the')) {
      claims.push({ is: 'some', low: some[0], high: some[1], ...span(i, i) });
      // "A few small towns" is a way to say it; what is counted is their schools.
      const of = [i + 1, i + 2].find((next) => NOT_SCHOOLS.test(word(next)));
      if (of !== undefined) {
        const why = 'the map counts schools and nothing else, so be sure it is true';
        claims.push({ is: 'look', why, ...span(i, of) });
      }
      return i + 1;
    }

    const still = STILL[here.word];
    if (still !== undefined) {
      const much = still === 'nothing' && word(i + 1) === 'much';
      claims.push({ is: 'still', how: much ? 'hardly' : still, ...span(i, i) });
      return i + 1;
    }

    if (here.capital && here.word !== 'i' && !here.word.startsWith("i'")) {
      if (!here.opens || !OPENERS.has(here.word)) {
        claims.push({
          is: 'wrong',
          why:
            'it is no place the map names, so it may be a school or a district; any other word ' +
            (here.opens ? 'goes later in the sentence, in small letters' : 'goes in small letters'),
          ...span(i, i),
        });
      }
    }
    return i + 1;
  };

  /** "A.M.", or "in the morning" and the like, from token `i` on. */
  const halfAt = (i: number): { half: 'am' | 'pm' | null; next: number } => {
    const joined = /^\s$/.test(tokens[i - 1]?.after ?? '');
    const said = word(i);
    if (joined && (said === 'am' || said === 'pm')) return { half: said, next: i + 1 };
    if (joined && said === 'in' && word(i + 1) === 'the') {
      if (word(i + 2) === 'morning') return { half: 'am', next: i + 3 };
      if (['afternoon', 'evening'].includes(word(i + 2))) return { half: 'pm', next: i + 3 };
    }
    if (joined && said === 'at' && word(i + 1) === 'night') return { half: 'pm', next: i + 2 };
    return { half: null, next: i };
  };

  const readNumber = (
    i: number,
    number: { value: number; next: number },
    how: 'at' | 'around' | 'by' | 'after' | 'before' | undefined,
  ): number => {
    const { value } = number;
    let { next } = number;
    // "five thirty", "five oh five": an hour, its minutes, and no more digits than a clock has.
    let minutes = 0;
    if (value >= 1 && value <= 12 && next === i + 1) {
      const oh = word(next) === 'oh' ? 1 : 0;
      const second = /^\s$/.test(tokens[i]?.after ?? '') ? numberAt(tokens, next + oh) : null;
      if (second !== null && second.value < 60 && (oh === 1 || second.value >= 10)) {
        minutes = second.value;
        next = second.next;
      }
      const clock = word(next) === "o'clock" ? 1 : 0;
      const { half, next: end } = halfAt(next + clock);
      // "By seven, ..." and "by seven it's ...", but not "by seven schools".
      const alone = /^[.,!?]/.test(tokens[end - 1]?.after ?? '') || !OF_SCHOOLS.test(word(end));
      const bare = how === undefined && half === null && clock === 0 && word(i + 1) !== 'oh';
      if (minutes > 0 && bare && /^(?:schools?|closed|late)$/.test(word(end))) {
        claims.push({
          is: 'wrong',
          why: 'a count is said whole, as in "five hundred and fifty": like this it is a clock time',
          ...span(i, end - 1),
        });
        return end;
      }
      if (half !== null || clock === 1 || minutes > 0 || (how !== undefined && alone)) {
        const minute = (value % 12) * 60 + minutes;
        claims.push({ is: 'clock', minute, half, how: how ?? 'at', ...span(i, end - 1) });
        return end;
      }
      next = number.next;
    }
    // "Six and a half hours".
    const halved = andAHalf(next) && word(next + 3) === 'hours';
    if (halved) next += 3;
    const unit = word(next);
    if (unit === 'hours' || unit === 'minutes' || (unit === 'hour' && value === 1)) {
      const last = unit !== 'minutes' && !halved && andAHalf(next + 1) ? next + 3 : next;
      claims.push({
        is: 'span',
        minutes: unit === 'minutes' ? value : value * 60 + (halved || last > next ? 30 : 0),
        more: isMore(i),
        ...span(i, last),
      });
      return last + 1;
    }
    /** The one of the next two words that says what is counted: "six hundred little kids". */
    const counted = (pattern: RegExp): number | undefined => {
      for (let k = next; k <= next + 1; k++) {
        if (!/^\s$/.test(tokens[k - 1]?.after ?? '')) return undefined;
        if (pattern.test(word(k))) return k;
        if (COUNT_IS_OVER.test(word(k))) return undefined;
      }
      return undefined;
    };
    const single = value === 1 && next === i + 1;
    const other = NOT_SCHOOLS.test(unit) ? next : counted(single ? PLACES : NOT_SCHOOLS);
    if (other !== undefined && NOT_SCHOOLS.test(word(other))) {
      claims.push({
        is: 'wrong',
        why: 'the map counts only schools, so nothing else can be counted',
        ...span(i, other),
      });
      return other + 1;
    }
    if (STAY_OPEN.test(text.slice(tokens[next - 1]?.to ?? 0))) {
      claims.push({
        is: 'wrong',
        why: 'the record does not say how many stayed open',
        ...span(i, next - 1),
      });
      return next;
    }
    if (unit === 'dozen') {
      claims.push({ is: 'wrong', why: NUMBER_ITSELF, ...span(i, next) });
      return next + 1;
    }
    // "One by one", "that one": no count.
    if (
      single &&
      other === undefined &&
      !['school', 'closed', 'late', 'closing', 'more'].includes(unit)
    ) {
      return next;
    }
    const two = `${word(i - 2)} ${word(i - 1)}`;
    const one = word(i - 1);
    if (
      ['almost', 'nearly', 'about', 'around', 'roughly', 'some', 'under', 'practically'].includes(
        one,
      ) ||
      ['close to', 'less than', 'fewer than', 'up to', 'or so', 'not even', 'not quite'].includes(
        two,
      )
    ) {
      claims.push({
        is: 'wrong',
        why: 'a count is never rounded: say "more than" the number it has passed',
        ...span(i - 1, next - 1),
      });
      return next;
    }
    if (one === 'another' || unit === 'more') {
      const added = unit === 'more' ? 'added' : 'another';
      claims.push({ is: 'count', value, how: added, ...span(i, next - 1) });
      return next;
    }
    const more = two === 'more than' || one === 'over' || one === 'past' || one === 'above';
    const least = two === 'at least';
    claims.push({
      is: 'count',
      value,
      how: more ? 'more' : least ? 'least' : one === 'exactly' ? 'exact' : 'plain',
      ...span(more || least ? i - (one === 'than' || least ? 2 : 1) : i, next - 1),
    });
    return next;
  };

  for (let i = 0; i < tokens.length;) i = read(i);
  return claims;
}

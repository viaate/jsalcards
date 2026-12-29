/**
 * The question around a school's name, as people type it: "what is the chance of school closing
 * tomorrow at Pine Hollow High", "pine hollow high snow day odds". The finder (finder.ts) looks up a
 * name, and every word that is not the school's makes it another school.
 *
 * Names have such words too (Snow Quenby, Friday Hollow, Open Meadow, Will Wrenwood), so nothing is
 * taken out word by word: only whole phrases, at the two ends of the text. Where the phrase next to
 * the name could be the name's own, the text with it is read first (`readings`). Only where all of
 * that fits nothing do small words that no name needs come off one by one ("yo", "any word on").
 */

import { stateNamed } from '../../web/src/search/said.ts';

/** One of these, in one group. */
const any = (...of: readonly string[]): string => `(?:${of.join('|')})`;
const maybe = (of: string): string => `(?:${of} )?`;

// --- The words -----------------------------------------------------------------------------------
// Of a text in lower case with one space between words and no marks (`wordsIn`).

const WEEKDAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)day';
const SHORT_DAY = '(?:mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)';
const MONTH = any(
  ...['jan(?:uary)?', 'feb(?:ruary)?', 'mar(?:ch)?', 'apr(?:il)?', 'may', 'june?', 'july?'],
  ...['aug(?:ust)?', 'sept?(?:ember)?', 'oct(?:ober)?', 'nov(?:ember)?', 'dec(?:ember)?'],
);
const NTH = '\\d{1,2}(?:st|nd|rd|th)?';
const TOMORROW = 'tom+or+ow|tmr+w?|tmw';
const DAY = any(
  `(?:for |by )?(?:today|tonight|${TOMORROW})(?: (?:morning|afternoon|evening|night))?`,
  `(?:for )?(?:this|next|coming) (?:morning|afternoon|evening|week|winter|${WEEKDAY}|${SHORT_DAY})`,
  `(?:(?:on|for|this|next) )?${WEEKDAY}(?: morning)?`,
  `on ${SHORT_DAY}`,
  `(?:(?:on|for) )?(?:${SHORT_DAY} )?${MONTH} ${NTH}(?: 20\\d\\d)?`,
  `(?:(?:on|for) )?\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?`,
  'on the \\d{1,2}(?:st|nd|rd|th)',
  'right now|now|currently|yet|in the morning',
);
const DAYS = `${DAY}(?: ${DAY})*`;

const SNOW_DAY = 'snow ?days?';
const HOURS = '(?:\\d|one|two|three) hour (?:delay|late start)';
/** What can happen to a school's day, as a thing: "a delay", "no school". */
const EVENT = any(
  SNOW_DAY,
  '(?:schools? )?(?:closings?|closures?|cancell?ations?|delays?)',
  'delayed (?:start|opening)|late start|early (?:dismissal|release)',
  HOURS,
  'no (?:school|class|classes)',
  'days? off',
);
/** The same of a school: "closed", "on a delay". */
const STATE = any(
  // "Or" by itself can be Oregon.
  '(?:closed|open|delayed|cancell?ed|on) or (?:closed|open|delayed|cancell?ed|not|off)',
  'clos(?:ed?|es|ing)|open(?:s|ed|ing)?|shut(?:ting)?(?: down)?',
  'cancell?(?:ed|ing|s)?|cancled|called off',
  `delay(?:s|ed|ing)?|on (?:a )?(?:delay|${HOURS})`,
  '(?:dismiss(?:ed|ing)?|let(?:ting)? out|releas(?:ed?|ing)|clos(?:ed?|es|ing)) early|start(?:s|ing)? late',
);
/** The same in words that names have too: only after "is" or "be". */
const LOOSE = any('(?:remote|virtual|online)(?: (?:learning|classes))?|in session|on|off|out');
const HAVE = `(?:have|has|had|having|get|gets|getting|got) ${maybe('(?:a|an|any)')}${any(
  EVENT,
  'school|class|classes',
)}(?: ${STATE})?`;
const ADVERB =
  '(?:(?:not|still|already|even|also|actually|really|probably|likely|supposed to|going to|gonna|likely to) )*';
const BE = '(?:(?:be|been|being|get|getting|gets) )?';
/** What a school does: "be closed", "still have school". */
const DOES = `${ADVERB}${BE}${ADVERB}${any(HAVE, STATE, LOOSE)}`;

const ASIDE = '(?:is|are|was|were|will|would|does|do|did|has|have|had|should|could|can|might)';
const NOT = '(?:isnt|arent|wasnt|wont|wouldnt|doesnt|dont|didnt|hasnt|havent)';
const AUX = any(ASIDE, NOT);
const AT = '(?:at|in|for|of|near|with)';
const PERSON =
  '(?:we|i|they|you|it|(?:the |my |our )?(?:kids?|students?|child|children|son|daughter|teachers))';
/** "Is it", "they are": after a name, whose own last word can be "Students". */
const ASKED = `(?:${AUX} (?:(?:schools?|we|i|they|it|there) )?|(?:we|they|it|schools?) ${AUX} )`;
const THE = '(?:(?:the|my|our|a|an|any|todays|tomorrows|current|latest) )*';
/** "Snow day chance", "odds", "school closing prediction". */
const CHANCES = `(?:(?:snow ?day|no school|closings?|closures?|cancell?ation|delay|weather|percent) )*${any(
  'chances?|odds|probability|likelihood|percent(?:age)?|calculator|predict(?:ion|ions|or)|forecast|outlook',
)}`;
const CHANCE = `(?:school )?${CHANCES}`;
/** "School closing status": never "status" alone. */
const NEWS =
  '(?:(?:school|snow ?day|closings?|closures?|closed|delays?|weather) )+(?:status|updates?|news|alerts?|info|reports?|lists?)';
/** What a chance is of: "a snow day", "school being closed", "going to school". */
const WHICH = any(
  `${maybe('(?:a|an|any|there being|there is|there will be|(?:us |them )?(?:having|getting))')}${maybe('(?:a|an|any)')}${EVENT}`,
  `${THE}(?:schools?|classes|${PERSON}) ${maybe(AUX)}${DOES}`,
  `(?:closing|cancell?ing|delaying) (?:school|classes)`,
);
const OF = `(?:of|for|that|if) ${any(WHICH, '(?:having |going to )?(?:school|classes)(?! (?:for|of) )')}`;
const WHAT = any(
  `(?:what|whats|how)(?: (?:high|good|big|likely|strong))?(?: (?:is|are|was|were|s|re))?`,
  '(?:is|are) there',
);

/** Words that ask, before the question itself. */
const PLEASE = `(?:(?:hey|hello|ok|okay|so|please|pls|just) )*(?:(?:can|could|would) you (?:please )?)?${any(
  ...[
    '(?:tell|show|give) (?:me|us)(?: about)?',
    'check(?: on)?',
    'look up',
    'find out',
    'let me know',
  ],
  ...['do (?:you|u) know', '(?:i )?(?:want|need) to know', 'i wonder', '(?:im |i am )?wondering'],
  ...['please', 'hey'],
)}(?: (?:if|whether))?`;

/** What can stand before a name, each a whole phrase; the longest that fits is taken. */
const BEFORE = [
  PLEASE,
  `(?:if|whether)`,
  DAYS,
  `(?:${WHAT} )?${THE}${any(CHANCE, NEWS)}(?: ${DAYS})?(?: ${any(OF, WHICH)})?(?: ${DAYS})?(?: (?:${AT}|that|if))?`,
  `how likely (?:is|are) (?:it(?: that)?|${WHICH}(?: ${DAYS})?(?: ${AT})?)`,
  `(?:${AUX} )?theres? (?:(?:is|be|going to be|gonna be|still|will be) )?${maybe('(?:a|an|any)')}${any(EVENT, 'school|class|classes')}(?: ${any(STATE, DAY)})*(?: ${AT})?`,
  `(?:(?:why|when) )?${AUX} ${THE}${any('schools?|class|classes', PERSON)} ${DOES}(?: ${DAYS})?(?: ${AT})?`,
  `(?:(?:why|when) )?${AUX} ${PERSON} (?:going|go|have to go|need to go) to school(?: ${DAYS})?(?: ${AT})?`,
  `${AUX} it (?:(?:be|going to be|gonna be) )?${maybe('(?:a|an)')}${EVENT}(?: ${DAYS})?(?: ${AT})?`,
  `${maybe('(?:a|an|any)')}${EVENT}(?: ${DAYS})?(?: ${AT})?`,
  `schools? ${any(STATE, 'being closed')}(?: ${DAYS})?(?: ${AT})?`,
  `school ${DAYS}(?: ${AT})?`,
  `closed(?: ${DAYS})?(?: ${AT})?`,
  `(?:i go to|my (?:school is|kids? goe?s? to))`,
].map((each) => new RegExp(`^(?:${each})(?= |$)`, 'u'));
/** "Is Pine Hollow High closed": the last thing before the name, and once only. */
const ASKS = new RegExp(`^(?:(?:why|when|how likely) )?${AUX}(?= )`, 'u');

/** What can stand after a name. */
const AFTER = [
  // One at a time: "Pine Hollow Middle 7/8 | tomorrow".
  DAY,
  'or not|please|pls|thanks|thank you',
  '(?:(?:because|cuz|cause|bc) of|due to|for|with|in) (?:the |all the |this )?(?:snow|weather|ice|cold|storm)',
  '(?:(?:go|going|be|get) )?back (?:to|in|at) school',
  // "Pine Hollow IS | be closed".
  `(?!(?:schools? )?is be )${ASKED}${DOES}`,
  `(?:schools? )?${ADVERB}(?:(?:be|been|being|get|getting) )?${ADVERB}${any(HAVE, STATE)}`,
  `(?:(?:be|going|being|go) )?${LOOSE}`,
  `(?:(?:${AUX} )?there ${BE})?${maybe('(?:a|an|any)')}${EVENT}`,
  `(?:${AUX} )?there (?:be )?(?:school|class|classes)`,
  `(?:${WHAT} ${THE})?${any(CHANCE, NEWS, 'status')}(?: ${OF})?(?: for)?`,
].map((each) => new RegExp(` (?:${each})$`, 'u'));
/** Between a name and its place: only what no name has. */
const BETWEEN = new RegExp(
  ` (?:(?:${AUX} )?${any(
    `${ADVERB}${BE}(?:closed|closing|cancell?ed|delayed|open)`,
    HAVE,
    `${THE}${CHANCES}`,
    '(?:school )?(?:closings?|closures?|delays?)',
    SNOW_DAY,
    'no school',
  )}(?: ${DAYS})?|(?:today|tonight|${TOMORROW}|on ${WEEKDAY}))(?: ${AT})?(?= )`,
  'u',
);

// --- What could be the name's own ----------------------------------------------------------------

/** Ends of a phrase that a name could start with: "snow day chance | Friday Hollow High". */
const NAMES_START = new RegExp(
  `(?:^| )(?:${WEEKDAY}|${TOMORROW}|morning|afternoon|evening|night|open)$|^\\S+$|^show me$`,
  'u',
);
/** Phrases that a name could end with. "School" is kept too: "Pine Hollow School closing". */
const NAMES_END = new RegExp(
  `^(?:(?:${WEEKDAY}|early .*|(?:remote|virtual|online) .*|days? off|for .*|.*/.*)|(?!(?:clos|cancel|delay[es]|to[dn]|${TOMORROW})).\\S*)$`,
  'u',
);
/** After "will" in a question about a name: "Will Pine Hollow be closed", and not Will Wrenwood. */
const WILL_ASKS =
  /^(?:schools? )?(?:(?:not|still|actually|really|also|even|probably|likely) )*(?:be|get|have|close|open|cancel|delay|dismiss|let|release|start|shut)\b/u;
const CLOSINGS = /^school (?:closings?|closures?|cancell?ations?|delays?)$/u;
const LEVEL = / (?:high|middle|elementary|elem|primary|intermediate|junior|senior)$/u;
/** A text of these alone names no school. */
const NAMES_NONE = new Set(
  (
    'the a an my our your this that it there here me us we i near in at for of to on and or is be next ' +
    'school schools district districts class classes kids local'
  ).split(' '),
);

/** Small words that a question can have at either end, and what follows a name in one. */
const SMALL = new Set(
  (
    'yo hi hello hey um uh so well ok okay any anyone anybody word what whats which who when whens ' +
    'why where wheres how hows time likely is are was were be been being do does did done has have ' +
    'had having will would could should can might gonna gotta going go goes get gets getting got to ' +
    'they we you i he she it its there theres that this these those if whether the a an of on at in ' +
    'for from about with by and or as but call called calling say says said saying know see check ' +
    'because cuz cause due then yet really maybe probably actually even also already ever not please ' +
    'pls plz thanks announce announced announcing decide decided need want think'
  ).split(' '),
);
const SMALL_AFTER = new Set([...SMALL, 'late', 'early', 'back', 'again', 'still', 'me', 'us']);
/** How often what is left is read again. */
const PASSES = 4;

interface Word {
  readonly text: string;
  readonly from: number;
  readonly to: number;
}

/** A text's words as the phrases have them, each with its place in the text. */
function wordsIn(text: string): Word[] {
  return [...text.matchAll(/[\p{L}\p{N}]+(?:['’./][\p{L}\p{N}]+)*/gu)].map((found) => ({
    text: found[0].toLowerCase().replace(/['’.]/gu, ''),
    from: found.index,
    to: found.index + found[0].length,
  }));
}

const ENDS_DAY = new RegExp(` ${DAYS}$`, 'u');
const ENDS_AT = new RegExp(` ${AT}$`, 'u');
const counted = (phrase: string): number => phrase.trim().split(' ').length;

interface Before {
  /** Where the name starts, and where it does if the last word taken is its own. */
  readonly at: number;
  readonly open: number | null;
  /** "Will" or "is", where a name can start with it. */
  readonly own: string | null;
  /** The word before the name asks what the school does: "is ... open". */
  readonly asks: boolean;
}
interface After {
  /** Where the name ends, and where it does if the phrase next to it is its own. */
  readonly to: number;
  readonly open: number | null;
  /** That phrase, and whether no other but a day is after the name. */
  readonly phrase: string;
  readonly only: boolean;
}

/** Takes phrases off the start until none fits. */
function cutsBefore(words: readonly Word[]): Before {
  let at = 0;
  let open: number | null = null;
  let rest = words.map(({ text }) => text).join(' ');
  for (;;) {
    let most = '';
    for (const phrase of BEFORE) {
      const found = phrase.exec(rest)?.[0] ?? '';
      if (found.length > most.length) most = found;
    }
    if (most === '') break;
    at += counted(most);
    rest = rest.slice(most.length + 1);
    open = NAMES_START.test(most) ? at - (most === 'show me' ? 2 : 1) : null;
    // "at": the name is next.
    if (ENDS_AT.test(most)) return { at, open: null, own: null, asks: false };
  }
  const asks = ASKS.exec(rest)?.[0];
  if (asks === undefined) return { at, open, own: null, asks: false };
  // "Will Wrenwood", "IS 392": the word can be the name's.
  const own = asks === 'will' || /^is \d/u.test(rest) ? asks : null;
  return { at: at + counted(asks), open: null, own, asks: true };
}

/** The same from the end. */
function cutsAfter(words: readonly Word[]): After {
  let to = words.length;
  let open: number | null = null;
  let last = '';
  let only = true;
  let rest = ` ${words.map(({ text }) => text).join(' ')}`;
  for (;;) {
    let most = '';
    for (const phrase of AFTER) {
      const found = phrase.exec(rest)?.[0] ?? '';
      if (found.length > most.length) most = found;
    }
    // "Leaders of Tomorrow" is a name to its end.
    if (most === '' || (/ of$/u.test(rest.slice(0, -most.length)) && ENDS_DAY.test(most))) break;
    const phrase = most.trim();
    rest = rest.slice(0, -most.length);
    const taken = counted(most);
    to -= taken;
    only &&= last === '' || ENDS_DAY.test(` ${last}`);
    last = phrase;
    // The word "school" before what happens can be the name's, and the name ends there: it is where
    // it has more than one, or a level before it. "School closings" are a district's as well.
    if (/^schools? /u.test(phrase)) {
      const isName = phrase.startsWith('schools') || LEVEL.test(rest);
      return { to: isName ? to + 1 : to, open: isName ? null : to + 1, phrase, only };
    }
    open = NAMES_END.test(phrase) ? to + taken : null;
  }
  return { to, open, phrase: last, only };
}

// --- A text ----------------------------------------------------------------------------------------

/** One name a text can be read as. */
export interface Reading {
  readonly name: string;
  /**
   * Its first or last two words where one of them is a question's as well ("will wrenwood", "meadow
   * open"): only a school that has them side by side is meant by it.
   */
  readonly first: readonly string[] | null;
  readonly last: readonly string[] | null;
}

export interface Readings {
  /**
   * The names the text can be read as, the likeliest first. Empty for a question that names nobody
   * ("is school closed tomorrow").
   */
  readonly names: readonly Reading[];
  /** The name without a question between it and its place, where there is one. */
  readonly apart: string | null;
  /**
   * What is left without the small words as well, for where none of them fits; null where that is no
   * name ("how does this work").
   */
  readonly least: string | null;
  /** It ends in "school closings", which are a district's as well as a school's. */
  readonly things: boolean;
}

/** Reads a text without the question around its name. */
export function readings(text: string): Readings {
  const words = wordsIn(text);
  // One word is a name, whatever it means.
  if (words.length < 2)
    return {
      ...{ names: [{ name: text, first: null, last: null }], least: text },
      ...{ apart: null, things: false },
    };
  const after = cutsAfter(words);
  const before = cutsBefore(words.slice(0, after.to));
  const { at } = before;
  const cut = (from: number, to: number): string =>
    text.slice(
      from === 0 ? 0 : words[from]!.from,
      to === words.length ? undefined : words[to - 1]!.to,
    );
  const isNone = (from: number, to: number): boolean =>
    words.slice(from, to).every(({ text: word }) => NAMES_NONE.has(word));
  // "Are any schools closed in Michigan" names none either.
  const isState = at > 0 && words[at - 1]!.text === 'in' && stateNamed(cut(at, after.to)) !== null;
  if ((at > 0 || after.to < words.length) && (isState || isNone(at, after.to)))
    return { names: [], least: null, apart: null, things: false };

  // "Will Wrenwood High School" asks nothing by its "Will", and "Will Pine Hollow be closed" does:
  // there it is the name's only where the name alone is none.
  const isThing = CLOSINGS.test(after.phrase);
  const isOwn =
    before.own !== null && !(before.own === 'will' && WILL_ASKS.test(after.phrase) && !isThing);
  const asks = after.to < words.length || text.includes('?');
  const starts = isOwn
    ? [at - 1, ...(asks ? [at] : [])]
    : before.own !== null
      ? [at, at - 1]
      : before.open === null
        ? [at]
        : [before.open, at];
  // "Is Pine Hollow School closing" says what it does; "Pine Hollow school closings" are things.
  const things = isThing && at === Number(isOwn);
  // "Is Pine Hollow open" asks for something: "open" is the name's only where it alone is none.
  const isAsked =
    before.asks && after.only && /^(?:open|remote|virtual|online)$/u.test(after.phrase);
  const ends =
    after.open === null ? [after.to] : isAsked ? [after.to, after.open] : [after.open, after.to];
  const names = starts.flatMap((from) =>
    ends.map((to) => ({
      name: cut(from, to),
      first: from < at ? [words[from]!.text, words[from + 1]?.text ?? ''] : null,
      last:
        to > after.to && (things || words[to - 1]!.text !== 'school')
          ? [words[to - 2]?.text ?? '', words[to - 1]!.text]
          : null,
    })),
  );
  const isSchool = after.open !== null && !things && after.phrase.startsWith('school ');
  const bare = cut(at, isSchool ? after.open : after.to);
  const apart = withoutBetween(bare, isOwn ? cut(at - 1, after.to) : null);
  return { names, least: withoutSmall(apart ?? bare), apart, things };
}

/** A text without the small words of a question at its ends, and without what they were around. */
function withoutSmall(text: string): string | null {
  let left = text;
  let small = false;
  for (let pass = 0; pass < PASSES; pass++) {
    const words = wordsIn(left);
    let from = 0;
    let to = words.length;
    while (from < to && SMALL.has(words[from]!.text)) from++;
    while (to > from && SMALL_AFTER.has(words[to - 1]!.text)) to--;
    const after = cutsAfter(words.slice(from, to));
    // The "school" before what is asked is the name's.
    to = from + (after.phrase.startsWith('school ') ? (after.open ?? after.to) : after.to);
    from += cutsBefore(words.slice(from, to)).at;
    small ||= from > 0 || to < words.length;
    const named = words.slice(from, to).filter(({ text: word }) => !NAMES_NONE.has(word));
    // One word left of a sentence is no name ("how does this work").
    if (named.length < (small ? 2 : 1)) return null;
    if (from === 0 && to === words.length) break;
    left = left.slice(words[from]!.from, words[to - 1]!.to);
  }
  return left;
}

/**
 * "Pine Hollow High closed tomorrow in Two Rivers" without what is asked in its middle. `own` is the
 * same with a word before it that can be the name's ("Will").
 */
function withoutBetween(name: string, own: string | null): string | null {
  const words = wordsIn(name);
  const line = ` ${words.map(({ text }) => text).join(' ')}`;
  const found = BETWEEN.exec(line);
  if (found === null || found.index === 0) return null;
  const phrase = found[0].trim();
  if (own !== null && !WILL_ASKS.test(phrase)) return withoutBetween(own, null);
  const from = counted(line.slice(0, found.index));
  const to = from + counted(phrase);
  return `${name.slice(0, words[from - 1]!.to)}, ${name.slice(words[to]!.from)}`;
}

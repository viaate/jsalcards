/**
 * The question around a school's name, as people type it: "what is the chance of school closing
 * tomorrow at Pine Hollow High", "pine hollow high snow day odds". The finder (finder.ts) looks up a
 * name, and every word that is not the school's makes it another school.
 *
 * Names have such words too (Snow Quenby, Friday Hollow, Open Meadow, Will Wrenwood), so nothing is
 * taken out word by word: only whole phrases, at the two ends of the text. Where the phrase next to
 * the name could be the name's own, the text with it is read first (`readings`). Only where all of
 * that fits nothing do all other words of a question come off the ends ("yo", "any word on"), those
 * that names have too as late as possible (`leastOf`).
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
/** A year that no name has: "Class of 2014" can be one's. */
const YEAR = '20[23]\\d';
const TOMORROW = 'tom+or+ow|tmr+w?|tmw';
/** Only with "on" and the like: a school can be called by any of them. */
const HOLIDAY = `(?:on|for|over|during|after|until) ${any(
  '(?:christmas|thanksgiving|new years)(?: (?:day|eve|break))?',
  '(?:the )?(?:winter|holiday|spring|fall) break|the holidays',
  '(?:mlk|martin luther king(?: jr)?|presidents?|veterans|columbus|labor|memorial|election) day',
)}`;
const THE_NTH = `the \\d{1,2}(?:st|nd|rd|th)(?: of ${MONTH})?`;
const DAY = any(
  HOLIDAY,
  `(?:for |by |until |till )?(?:today|tonight|${TOMORROW})(?: (?:morning|afternoon|evening|night))?`,
  `(?:for )?(?:this|next|coming) (?:morning|afternoon|evening|week|winter|${WEEKDAY}|${SHORT_DAY})`,
  `(?:(?:on|for|this|next|until|till) )?${WEEKDAY}(?: morning)?`,
  `on ${SHORT_DAY}`,
  `(?:(?:on|for) )?(?:${SHORT_DAY} )?${any(`${MONTH} ${NTH}`, `${NTH} (?:of )?${MONTH}`)}(?: ${YEAR})?`,
  // "2026-12-30", before the year alone.
  `(?:(?:on|for) )?${any(`${YEAR} \\d{1,2} \\d{1,2}`, `\\d{1,2} \\d{1,2} ${YEAR}`)}`,
  `(?:(?:on|for|in) )?(?:${MONTH} |winter )?${YEAR}`,
  `(?:(?:on|for) )?\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?`,
  `on ${THE_NTH}`,
  '(?:all|for the|the (?:whole|entire|rest of the)) (?:day|week)',
  'right now|now|currently|yet|again|in the morning',
);
const DAYS = `${DAY}(?: ${DAY})*`;

const SNOW_DAY = 'snow ?days?';
/** How long: "2 hours", "an hour and a half", "90 mins". */
const LENGTH =
  '(?:\\d{1,3}|an?|one|two|three)(?: and a half)? ?(?:hours?|hrs?|min(?:ute)?s?)(?: and a half)?';
const HOURS = `${LENGTH} (?:delay|late(?: (?:start|opening))?)`;
/** "Winter weather closing": no name ends in any of them. */
const CAUSE = '(?:snow|winter|storm|weather|related|inclement|severe|emergency)';
const CLOSURE = '(?:closings?|closures?|cancell?ations?|delays?)';
const NOW = '(?:live|latest|current)';
/** What can happen to a school's day, as a thing: "a delay", "no school". */
const EVENT = any(
  SNOW_DAY,
  `${maybe(NOW)}(?:schools? )?(?:${CAUSE} )*${CLOSURE}`,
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
/** What a school does to its own day: "cancel school", "calling off classes". */
const CANCELS =
  '(?:cancell?(?:s|ed|ing)?|call(?:s|ed|ing)? off|clos(?:es?|ed|ing)|delay(?:s|ed|ing)?|' +
  'dismiss(?:es|ed|ing)?|let(?:s|ting)? out) (?:school|class|classes)';
/** The same in words that names have too: only after "is" or "be". */
const LOOSE = any(
  '(?:remote|virtual|online)(?: (?:learning|classes))?|in (?:session|person)|on|off|out(?: of school)?',
);
const HAVE = `(?:(?:have|has|had|having|get|gets|getting|got) ${maybe('(?:a|an|any)')}${any(
  EVENT,
  'school|class|classes',
)}(?: ${STATE})?|call(?:s|ed|ing)? (?:for )?an? ${EVENT})`;
const ADVERB =
  '(?:(?:not|just|still|already|even|also|actually|really|probably|likely|supposed to|going to|gonna|likely to|to) )*';
const BE = '(?:(?:be|been|being|get|getting|gets) )?';
/** What a school does: "be closed", "still have school". */
const DOES = `${ADVERB}${BE}${ADVERB}${any(HAVE, CANCELS, STATE, LOOSE)}`;

const ASIDE = '(?:is|are|was|were|will|would|does|do|did|has|have|had|should|could|can|might)';
const NOT = '(?:isnt|arent|wasnt|wont|wouldnt|doesnt|dont|didnt|hasnt|havent)';
const AUX = any(ASIDE, NOT);
const AT = '(?:at|in|for|of|near|around|with)';
const PEOPLE =
  '(?:(?:the|my|our|all|all the) )?(?:kids?|students?|child|children|son|daughter|teachers|staff)';
const PERSON = `(?:we|i|they|you|it|${PEOPLE})`;
/** "Is it", "they are": after a name, whose own last word can be "Students". */
const ASKED = `(?:${AUX} (?:(?:schools?|we|i|they|it|there) )?|(?:we|they|it|schools?) ${AUX} )`;
const THE = '(?:(?:the|my|our|a|an|any|todays|tomorrows|current|latest) )*';
/** "Snow day chance", "odds", "school closing prediction". */
const CHANCES = `(?:(?:snow ?day|no school|closings?|closures?|cancell?ation|delay|weather|percent) )*${any(
  'chances?|odds|probability|likelihood|percent(?:age)?|calculator|predict(?:ion|ions|or)|forecast|outlook',
)}`;
const CHANCE = `(?:school )?${CHANCES}`;
const TOLD =
  '(?:status|updates?|news|alerts?|info(?:rmation)?|reports?|lists?|announcements?|notices?|schedule)';
/** "School closing status", "live updates": never "news" alone. */
const NEWS = `(?:(?:school|snow ?day|closed|operating|${CLOSURE}|${CAUSE}|${NOW}) )+${TOLD}`;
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

/** This site, as a tool that searches says where: "site:snowlightmap.com". */
const SITE = '(?:(?:site|https?) )?(?:www)?snowlight(?: ?map)?(?:com)?';
/** Words that ask, before the question itself. */
const PLEASE = `(?:(?:hey|hello|ok|okay|so|please|pls|just) )*(?:(?:can|could|would) you (?:please )?)?${any(
  ...[
    '(?:tell|show|give) (?:me|us)(?: about)?',
    'check(?: on)?',
    'look up',
    'find out',
    'let me know',
  ],
  ...[
    '(?:do|does) (?:you|u|anyone|anybody) (?:know|think)',
    '(?:i )?(?:want|need) to know',
    'i wonder',
    '(?:im |i am )?wondering',
  ],
  ...['please', 'hey'],
)}(?: (?:if|whether))?`;

/** What can stand before a name, each a whole phrase; the longest that fits is taken. */
const BEFORE = [
  SITE,
  PLEASE,
  `(?:if|whether)`,
  DAYS,
  `(?:${WHAT} )?${THE}${any(CHANCE, NEWS)}(?: ${DAYS})?(?: ${any(OF, WHICH)})?(?: ${DAYS})?(?: (?:${AT}|that|if))?`,
  `how likely (?:is|are) (?:it(?: that)?|${WHICH}(?: ${DAYS})?(?: ${AT})?)`,
  `(?:${AUX} )?theres? (?:(?:is|be|going to be|gonna be|still|will be) )?${maybe('(?:a|an|any)')}${any(EVENT, 'school|class|classes')}(?: ${any(STATE, DAY)})*(?: ${AT})?`,
  // "Do kids at | Pine Hollow High | have school".
  `(?:(?:why|when) )?${AUX} ${PEOPLE} (?:at|from|who go to|that go to)`,
  `(?:${AUX} )?(?:all )?${THE}schools (?:in|near|around)`,
  `(?:(?:why|when) )?${AUX} ${THE}${any('schools?|class|classes', PERSON)} ${DOES}(?: ${DAYS})?(?: ${AT})?`,
  `(?:(?:why|when) )?${AUX} ${PERSON} (?:going|go|have to go|need to go) to(?: school(?: ${DAYS})?(?: ${AT})?)?`,
  `${AUX} it (?:(?:be|going to be|gonna be) )?${maybe('(?:a|an)')}${EVENT}(?: ${DAYS})?(?: ${AT})?`,
  `${AUX} it snow(?: enough)?(?: to ${any(CANCELS, STATE)})?(?: ${DAYS})?(?: ${AT})?`,
  `${maybe('(?:a|an|any)')}${EVENT}(?: ${DAYS})?(?: ${AT})?`,
  `schools? ${any(STATE, 'being closed')}(?: ${DAYS})?(?: ${AT})?`,
  `school ${DAYS}(?: ${AT})?`,
  `closed(?: ${DAYS})?(?: ${AT})?`,
  `(?:i go to|my school is|${PEOPLE} goe?s? to)`,
].map((each) => new RegExp(`^(?:${each})(?= |$)`, 'u'));
/** "Is Pine Hollow High closed": the last thing before the name, and once only. */
const ASKS = new RegExp(`^(?:(?:(?:what|why|when|how|how likely) )?${AUX}|whats|hows)(?= )`, 'u');

/** What can stand after a name. */
const AFTER = [
  SITE,
  // One at a time: "Pine Hollow Middle 7/8 | tomorrow".
  DAY,
  THE_NTH,
  'or (?:not|no|nah|what)|please|pls|thanks|thank you',
  `(?:(?:by|for) )?${LENGTH}(?: (?:late|early|later|earlier|behind))?`,
  `(?:(?:because|cuz|cause|bc) of|due to|for|with|in|after|during) (?:the |all the |this )?(?:${CAUSE} )*(?:snow|weather|ice|cold|storm)`,
  '(?:go|going|be|get|start|open) back(?: up)?(?: (?:to|in|at) school)?|back (?:to|in|at) school',
  // "Pine Hollow IS | be closed".
  `(?!(?:schools? )?is be )${ASKED}${DOES}`,
  `(?:schools? )?${ADVERB}(?:(?:be|been|being|get|getting) )?${ADVERB}${any(HAVE, CANCELS, STATE)}`,
  `(?:(?:be|going|being|go|doing) )?${LOOSE}`,
  `(?:(?:${AUX} )?there ${BE})?${maybe('(?:a|an|any)')}${EVENT}`,
  // Only after a name: one can be such a word and "School" itself.
  `(?:${CAUSE} )+school ${CLOSURE}`,
  `(?:${AUX} )?there (?:be )?(?:school|class|classes)`,
  `(?:${WHAT} ${THE})?${any(CHANCE, NEWS, 'status')}(?: ${any(OF, WHICH)})?(?: for)?`,
].map((each) => new RegExp(` (?:${each})$`, 'u'));
/** After "Pine Hollow | students | have school": whose day it is. A name can end so too. */
const WHOSE = new RegExp(` ${PEOPLE}$`, 'u');
/** "Open tomorrow | or | closed": it joins two of them, and is not Oregon. */
const JOINS = / (?:or|and|but)$/u;
/**
 * Between a name and its place, which no "School" and no level starts ("Pine Hollow Open Elementary"):
 * only what no name has but "Leaders of Tomorrow".
 */
const BETWEEN = new RegExp(
  `(?<! (?:of|for)) (?:(?:${AUX} (?:it )?)?${any(
    `${ADVERB}${BE}${ADVERB}${STATE}(?: (?:by |for )?${LENGTH})?`,
    HAVE,
    CANCELS,
    `${THE}${CHANCES}`,
    `${maybe(NOW)}(?:school )?(?:${CAUSE} )*${CLOSURE}(?: ${TOLD})?`,
    SNOW_DAY,
    'no school',
  )}(?: ${DAYS})?|(?:today|tonight|${TOMORROW}|on ${WEEKDAY}))(?: ${AT})?(?= (?!(?:(?:high |middle )?schools?|elementary|elem|primary|intermediate|campus|academy)(?: |$)))`,
  'gu',
);
/** How many of those are tried. */
const GAPS_MOST = 2;
const CLOSES = /(?:^| )(?:clos|cancel|shut)/u;

// --- What could be the name's own ----------------------------------------------------------------

/** Ends of a phrase that a name could start with: "snow day chance | Friday Hollow High". */
const NAMES_START = new RegExp(
  `(?:^| )(?:${WEEKDAY}|${TOMORROW}|morning|afternoon|evening|night|open|chance)$|^\\S+$|^show me$`,
  'u',
);
/** Phrases that a name could end with. "School" is kept too: "Pine Hollow School closing". */
const NAMES_END = new RegExp(
  `^(?:(?:${WEEKDAY}|early .*|(?:remote|virtual|online) .*|days? off|for .*|.*/.*|(?:clos|delay)\\S* school)|(?!(?:clos|cancel|delay[es]|to[dn]|${TOMORROW}|${YEAR})).\\S*)$`,
  'u',
);
/** What a name can end with of a longer phrase: "Second | Chance | snow day", not "chance of". */
const OWN_CHANCE = /^chances?(?: school)?(?= (?!(?:of|that|for|if) ))/u;
/** After "will" in a question about a name: "Will Pine Hollow be closed", and not Will Wrenwood. */
const WILL_ASKS =
  /^(?:schools? )?(?:(?:not|still|actually|really|also|even|probably|likely) )*(?:be|get|have|close|open|cancel|delay|dismiss|let|release|start|shut)\b/u;
/** "School closings", "school closing status". */
const CLOSINGS = new RegExp(`^school ${any(`(?:${CAUSE} )*${CLOSURE}(?: ${TOLD})?`, TOLD)}$`, 'u');
/** What is asked for after a name, and not what it does: "snow day chance", "closings". */
const THING = new RegExp(`^(?:an? |any )?${any(CHANCE, NEWS, EVENT, 'status')}(?= |$)`, 'u');
const LEVEL = / (?:high|middle|elementary|elem|primary|intermediate|junior|senior)$/u;
const SCHOOL = /^schools?$/u;
/** A name's own "School" or its level, with more after it. */
const SAYS_SCHOOL = / (?:school|high|middle|elementary|elem|primary|intermediate|junior|senior) /u;
/** A text of these alone names no school. */
const NAMES_NONE = new Set(
  (
    'the a an my our your this that it there here me us we i near in at for of to on and or is be next ' +
    'school schools district districts class classes kids local area town'
  ).split(' '),
);

/** Words that a question can have at either end, and between a name and its place: no name needs them. */
const SMALL = new Set(
  (
    'yo hey um uh well ok any anyone anybody what whats wat which who when whens ' +
    'where wheres how hows many much likely is are was were be been being do does did done doing has have ' +
    'had having would could should can might gonna gotta going go goes get gets getting got to ' +
    'they we id she it there theres that this these those if whether the a an of on ' +
    'at in for from about with by and or as but call called calling say says said saying know see ' +
    'because cuz cause then yet really maybe probably actually even also already ever not please ' +
    'pls plz thanks me announce announced announcing decide decided need want let us lol lmao ' +
    'expect hear send your her their again closed close closes closing closings closure closures ' +
    'opens opened opening cancel cancels canceled cancelled canceling cancelling canceld cancellation ' +
    'cancellations delays delayed delaying shut shuts shutting off late starts started starting ' +
    'dismiss dismissed dismissal release released snowing snowday icy weather inclement holidays ' +
    'today tonight chances odds percent percentage probability likelihood prediction predictor ' +
    'forecast calculator status update updates alert alerts report reports announcement ' +
    'announcements notice notices notification schedule calendar latest currently official website'
  ).split(' '),
);
/** Words of a question that names have too: next to the name, a school that has them goes first. */
const LOUD = new Set(
  (
    'u r i hi hello you im he its why word check due will so okay time think tell too open delay down out early start back still snow ice cold ' +
    'storm winter break holiday day days tomorrow chance news info remote virtual online session person ' +
    'year class classes school schools kid kids student students child children teachers staff my our ' +
    'his heard like just next last all whole hour hours work information emergency ' +
    'usa asap fr'
  ).split(' '),
);
export const isSmall = (word: string): boolean => SMALL.has(word);
const isAsking = (word: string): boolean => isSmall(word) || LOUD.has(word);
const A_DAY = new RegExp(`^${WEEKDAY}$`, 'u');
/** "Schools closed in May". */
const A_TIME = new RegExp(`^${any(MONTH, 'winter')}$`, 'u');
/** Words that names have between two others, and never at an end: "Word of Quenby". */
const LINK = /^(?:of|for|and|the|a|in|not|about)$/u;
/**
 * How many of some words, from the first on, can be a name's own, as an initial or "7/8" can: the
 * most and the fewest. "Word of | Quenby" and "Quenby | for all", but not "of | Quenby".
 */
function ownIn(words: readonly { readonly text: string }[]): Set<number> {
  const own: number[] = [];
  for (const [n, { text }] of words.entries()) {
    if (LOUD.has(text) || /^(?:[^a]|.*\/.*)$/u.test(text) || A_DAY.test(text)) own.push(n + 1);
    else if (!LINK.test(text)) break;
  }
  return new Set(own.length === 0 ? [] : [own.at(-1)!, own[0]!]);
}
/** That something was asked of a school, and not just anything: one word that is left names one. */
const ABOUT =
  /\b(?:clos(?:e|ed|es|ing|ings|ures?)|cancel\w*|delay\w*|open\w*|shut\w*|dismiss\w*|snow ?days?|weather|remote|virtual|snowlight\w*|(?:have|has|having|any|no) (?:school|class|classes))\b/u;
/** How often what is left is read again. */
const PASSES = 4;

export interface Word {
  readonly text: string;
  /** Which word of the text it is, and its letters there. */
  readonly n: number;
  readonly from: number;
  readonly to: number;
  /** "High's". */
  readonly owns: boolean;
}

/** A text's words as the phrases have them, each with its place in the text. */
function wordsIn(text: string): Word[] {
  return [...text.matchAll(/[\p{L}\p{N}]+(?:['’./][\p{L}\p{N}]+)*/gu)].map((found, n) => ({
    // "12.30.2026" is "12/30/2026".
    text: found[0]
      .toLowerCase()
      .replace(/(?<=\d)\.(?=\d)/gu, '/')
      .replace(/['’.]/gu, ''),
    n,
    from: found.index,
    to: found.index + found[0].length,
    owns: /['’]s$/iu.test(found[0]),
  }));
}

const lineOf = (words: readonly Word[]): string => words.map(({ text }) => text).join(' ');
const ENDS_DAY = new RegExp(` ${DAYS}$`, 'u');
const ONLY_DAYS = new RegExp(`^${DAYS}$`, 'u');
const ENDS_AT = new RegExp(` ${AT}$`, 'u');
const ENDS_IN = /(?:^| )(?:in|near|around)$/u;
const counted = (phrase: string): number => phrase.trim().split(' ').length;
/** The longest of the phrases that fits, or ''. */
const longest = (phrases: readonly RegExp[], rest: string): string => {
  let most = '';
  for (const phrase of phrases) {
    const found = phrase.exec(rest)?.[0] ?? '';
    if (found.length > most.length) most = found;
  }
  return most;
};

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
  let rest = lineOf(words);
  for (;;) {
    const most = longest(BEFORE, rest);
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
  let rest = ` ${lineOf(words)}`;
  const take = (phrase: string): void => {
    rest = rest.slice(0, -phrase.length);
    to -= counted(phrase);
  };
  for (;;) {
    const most = longest(AFTER, rest);
    // "Leaders of Tomorrow" is a name to its end.
    if (most === '' || (rest.slice(0, -most.length).endsWith(' of') && ENDS_DAY.test(most))) break;
    take(most);
    const phrase = most.trim();
    only &&= last === '' || ENDS_DAY.test(` ${last}`);
    last = phrase;
    // The word "school" before what happens can be the name's, and the name ends there: it is where
    // it has more than one, or a level before it. "School closings" are a district's as well. After
    // a school and its state ("Pine Hollow High Two Rivers MI") it is the question's.
    if (/^schools? /u.test(phrase)) {
      const isName = phrase.startsWith('schools') || LEVEL.test(rest);
      const isAsked =
        SAYS_SCHOOL.test(rest) && stateNamed(rest.slice(rest.lastIndexOf(' '))) !== null;
      return { to: isName ? to + 1 : to, open: isName || isAsked ? null : to + 1, phrase, only };
    }
    const own = NAMES_END.test(phrase) ? phrase : OWN_CHANCE.exec(phrase)?.[0];
    open = own === undefined ? null : to + counted(own);
    const joins = JOINS.exec(rest)?.[0];
    if (joins !== undefined && longest(AFTER, rest.slice(0, -joins.length)) !== '') {
      take(joins);
      open = null;
    }
  }
  const whose = WHOSE.exec(rest)?.[0];
  if (last !== '' && !ENDS_DAY.test(` ${last}`) && whose !== undefined && whose !== rest) {
    open = to;
    take(whose);
  }
  return { to, open, phrase: last, only };
}

// --- A text ----------------------------------------------------------------------------------------

/**
 * What a question is about where it is not the name that does something: a place ("snow day in ..."),
 * all schools there ("school closings ..."), or a day ("snow day chance ..."). A town alone names no
 * school in those.
 */
export type Subject = 'place' | 'schools' | 'day' | null;

/** Two words that one school has side by side, where one of them is a question's as well. */
export type Pair = readonly [string, string];

/** One name a text can be read as. */
export interface Reading {
  readonly name: string;
  /** The same as it was typed, to say it back. */
  readonly said: string;
  /**
   * Its first two words or two others ("will wrenwood", "meadow open") where only a school that has
   * them side by side is meant by it.
   */
  readonly first: Pair | null;
  readonly last: Pair | null;
  /**
   * Another name in the same words. With a `pair` it is as likely, for a school that has those side by
   * side ("Pine co schools"); without, it is looked up where the first fits nothing.
   */
  readonly or: { readonly name: string; readonly pair: Pair | null } | null;
  /**
   * A word beside it was left out that a name has as well ("Pine Hollow | Day | School"): what fits
   * is only close to what was said.
   */
  readonly isLess: boolean;
  readonly subject: Subject;
}
const PLAIN = { first: null, last: null, or: null, isLess: false } as const;

export interface Readings {
  /**
   * The names the text can be read as, the likeliest first. Empty for a question that names nobody
   * ("is school closed tomorrow").
   */
  readonly names: readonly Reading[];
  /**
   * What is left without all other words a question has at its ends, for where none of those fits;
   * the last of them is the shortest. Empty where that is no name ("how does this work").
   */
  readonly least: readonly Reading[];
  /** The words of the shortest of them. */
  readonly kept: readonly Word[];
  /** It ends in "school closings", which are a district's as well as a school's. */
  readonly things: boolean;
}

const NOBODY: Readings = { names: [], least: [], kept: [], things: false };

/** Things and not what a school does: "snow day chance", and not "Pine Hollow closing". */
const EVENTS = `${any(CHANCE, SNOW_DAY, HOURS, 'delays?|cancell?ations?|early dismissal')}(?= |$)`;
const OF_DAY = new RegExp(`(?:^| )${EVENTS}`, 'u');
const IS_OF_DAY = new RegExp(`^(?:an? |any )?${EVENTS}`, 'u');

/** What the words before and after a name ask about. */
function subjectOf(before: string, after: string): Subject {
  if (ENDS_IN.test(before)) return 'place';
  if (before.endsWith(' at')) return null;
  if (/^(?:schools? (?:clos|cancel|delay)|closings|closures)/u.test(after)) return 'schools';
  const isDays = after === '' || ONLY_DAYS.test(after);
  if (isDays && /\b(?:schools?|closings|closures)\b/u.test(before)) return 'schools';
  return IS_OF_DAY.test(after) || (isDays && OF_DAY.test(before)) ? 'day' : null;
}

/** Reads a text without the question around its name. */
export function readings(text: string): Readings {
  const words = wordsIn(text);
  // One word is a name, whatever it means.
  if (words.length < 2) {
    const names = [{ ...PLAIN, name: text, said: text, subject: null }];
    return { names, least: names, kept: words, things: false };
  }
  /** Some of its words as they are written, with a comma where others were between them. */
  const say = (some: readonly Word[], without = 0): string => {
    let said = '';
    for (const [n, { n: at, from, to }] of some.entries()) {
      const last = some[n - 1];
      const end = at === words.length - 1 ? text.length : to;
      const isNext = last !== undefined && last.n + 1 === at;
      const start = isNext ? last.to : at === 0 ? 0 : from;
      said += (last === undefined || isNext ? '' : ', ') + text.slice(start, end);
    }
    return said.slice(0, said.length - without);
  };
  const after = cutsAfter(words);
  const before = cutsBefore(words.slice(0, after.to));
  const { at } = before;
  const subject = subjectOf(lineOf(words.slice(0, at)), lineOf(words.slice(after.to)));
  // "Are any schools closed in Michigan" names none either, but New York is a city too.
  const isNobody = (some: readonly Word[], of: Subject): boolean =>
    some.every(({ text: word }) => NAMES_NONE.has(word)) ||
    (of !== null && A_TIME.test(lineOf(some))) ||
    (of !== null && stateNamed(say(some)) !== null && lineOf(some) !== 'new york');
  // But "Is Michigan School closed" can.
  const isOpen = after.open !== null && !CLOSINGS.test(after.phrase);
  const of = isOpen && subject !== 'place' ? null : subject;
  if ((at > 0 || after.to < words.length) && isNobody(words.slice(at, after.to), of)) return NOBODY;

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
  const pairAt = (to: number): Pair => [words[to - 2]?.text ?? '', words[to - 1]?.text ?? ''];
  const ends = (
    after.open === null ? [after.to] : isAsked ? [after.to, after.open] : [after.open, after.to]
  ).flatMap((to) => {
    const isKept = to > after.to && (things || words[to - 1]!.text !== 'school');
    const without = to === after.to && THING.test(after.phrase) ? extraIn(words.slice(0, to)) : 0;
    const whole = { to, without: 0, last: isKept || without > 0 ? pairAt(to) : null };
    return without === 0 ? [whole] : [whole, { to, without, last: null }];
  });
  const isSchool = after.open !== null && !things && after.phrase.startsWith('school ');
  const end = isSchool ? after.open : after.to;
  const gaps = gapsIn(words, at, end);
  // A name that has words of a question in it has them next to its own: "Meadow | Open | Doors", and
  // "Doors School | open in | Meadow" is not that one.
  const isWhole = gaps[0]?.closes === false;
  const inside = isWhole ? pairAt(gaps[0]!.from + 1) : null;
  const names = starts.flatMap((from) =>
    ends.map(({ to, without, last }): Reading => {
      const name = say(words.slice(from, to), without);
      const first = from < at ? pairAt(from + 2) : null;
      const part = partAfter(words, to);
      const said = part === 0 ? name : say(words.slice(from, to + part));
      return { ...PLAIN, name, said, first, last: last ?? inside, isLess: part > 0, subject };
    }),
  );
  let left = words.slice(at, end);
  for (const [n, gap] of gaps.entries()) {
    const phrase = lineOf(words.slice(gap.from, gap.to));
    const from = before.own === 'will' && WILL_ASKS.test(phrase) ? [at, at - 1] : starts;
    // "Closed tomorrow | Friday Hollow": a town can start with a day.
    const to = A_DAY.test(words[gap.to - 1]!.text) ? [gap.to - 1, gap.to] : [gap.to];
    const without = (first: number, then: number): Word[] => [
      ...words.slice(first, gap.from),
      ...words.slice(then, end),
    ];
    if (n === 0) left = without(before.own === null ? at : from[0]!, gap.to);
    const placed = from.flatMap((first) =>
      to.map((then): Reading => {
        const name = say(without(first, then));
        const pairs = {
          first: first < at ? pairAt(first + 2) : null,
          last: then < gap.to ? pairAt(then + 2) : null,
        };
        return { ...PLAIN, ...pairs, name, said: name, subject };
      }),
    );
    // No name has "closed" in it: the text with it is hardly one.
    if (n === 0 && !isWhole) names.unshift(...placed);
    else names.push(...placed);
  }
  const { least, kept } = leastOf(words, left, say, isNobody);
  // "Yo is Meadow | Open | Doors closed", where that is still in what is left.
  if (isWhole) {
    const whole = leastOf(words, words.slice(at, end), say, isNobody);
    if (whole.kept.includes(words[gaps[0]!.from]!))
      least.unshift(...whole.least.map((each) => ({ ...each, last: each.last ?? inside })));
  }
  return {
    names: names.flatMap(inMississippi).map(inState),
    least: least.flatMap(inMississippi).map(inState),
    ...{ kept, things },
  };
}

/** "Schools closed in Two Rivers MS": a middle school after a name, and the state after a town. */
function inMississippi(reading: Reading): Reading[] {
  const name = reading.name.replace(/[\s,]+(ms)\P{L}*$/iu, ', $1');
  const { subject } = reading;
  if (name === reading.name || (subject !== 'place' && subject !== 'schools')) return [reading];
  return subject === 'place' ? [{ ...reading, name }] : [{ ...reading, name }, reading];
}

/** What stands after a town and its state for the district there. */
const ITS_SCHOOLS = /^(?:(?:public|city|area|county|community) )?(?:schools|school district)\b/iu;
/** Two letters between two other words, and those of them that a town can start with ("La Quenby"). */
const CODES = /(?<=[^\s,])\s+([a-z]{2})\s+(?=\S)/giu;
const STARTS_TOWN = /^(?:la|mt|de)$/u;

/**
 * "Two Rivers MI schools", "Two Rivers MI Pine Hollow High": a state by its two letters in the middle,
 * which said.ts reads at the end alone. Before "schools" nothing is likelier, whatever word it is
 * ("in"), but "co" is a county as well; anywhere else the text as it is goes first.
 */
function inState(reading: Reading): Reading {
  const { name } = reading;
  const codes = [...name.matchAll(CODES)]
    .map(({ 0: gap, 1: code = '', index }) => ({
      ...{ code, before: name.slice(0, index), after: name.slice(index + gap.length) },
    }))
    .filter(({ code }) => stateNamed(code) !== null);
  const said = ({ before, code, after }: (typeof codes)[number]): string =>
    `${before} ${after.replace(/[\s,]+$/u, '')}, ${code}`;
  const ofSchools = codes.find(({ after }) => ITS_SCHOOLS.test(after));
  if (ofSchools !== undefined) {
    const { code, before, after } = ofSchools;
    const [last, next] = [wordsIn(before).at(-1)?.text ?? '', wordsIn(after)[0]?.text ?? ''];
    const pair: Pair = code.toLowerCase() === 'co' ? [last, 'county'] : [code, next];
    return { ...reading, name: said(ofSchools), or: { name, pair } };
  }
  // "OR" in a text of small letters is no "or".
  const isWritten = (code: string): boolean => /\p{Ll}/u.test(name) && !/\p{Ll}/u.test(code);
  const isWord = (code: string): boolean => SMALL.has(code) || STARTS_TOWN.test(code);
  const state = codes.find(({ code }) => isWritten(code) || !isWord(code.toLowerCase()));
  const isSaid = stateNamed(wordsIn(name).at(-1)?.text ?? '') !== null;
  return state === undefined || isSaid
    ? reading
    : { ...reading, or: { name: said(state), pair: null } };
}

/** Letters at the end of a name that are the question's: "Pine Hollow High's | chance". */
function extraIn(name: readonly Word[]): number {
  const last = name.at(-1);
  if (last === undefined) return 0;
  if (last.owns) return 2;
  return last.text === 'schools' && LEVEL.test(` ${name.at(-2)?.text ?? ''}`) ? 1 : 0;
}

/**
 * Words beside a name that make it another school: "Snow | Pine Hollow", "Pine Hollow | Day School".
 * Where they are left out, what is found is only close.
 */
const PART =
  /^(?:day|open|early|remote|virtual|online|winter|snow|ice|cold|storm|chance|kids?|children|students?)$/u;
const ONLINE = /^(?:remote|virtual|online)$/u;
/** "Yo snow day | Pine Hollow High": the last of these words is the question's. */
const ENDS_THING = new RegExp(` ${any(CHANCE, EVENT)}$`, 'u');

/** Whether the last of the words before a name is one of those. */
const isPartBefore = (head: readonly Word[]): boolean =>
  PART.test(head.at(-1)?.text ?? '') && !ENDS_THING.test(` ${lineOf(head)}`);

/** How many of a text's words from `to` on, where a name ends, can make it another one. */
function partAfter(words: readonly Word[], to: number): number {
  const [next = '', then = ''] = words.slice(to, to + 2).map(({ text }) => text);
  // "Online virtual school" is one too, and "winter storm school closing" is none.
  let end = to;
  while (ONLINE.test(words[end]?.text ?? '')) end++;
  if (end === to && PART.test(next)) end++;
  if (end > to && SCHOOL.test(words[end]?.text ?? '')) return end + 1 - to;
  // "Pine Hollow Virtual | closed", but not "Pine Hollow | virtual tomorrow".
  const isClosed = /^(?:clos|cancel|delay)/u.test(then);
  const isPart = next === 'day' ? then !== 'off' : isClosed && ONLINE.test(next);
  return Number(isPart);
}

/** Whether the first of some words is a question's: "School for the Arts" is a name. */
const isFirstAsking = (words: readonly Word[], from: number): boolean =>
  isAsking(words[from]!.text) &&
  !(SCHOOL.test(words[from]!.text) && /^(?:of|for)$/u.test(words[from + 1]?.text ?? ''));

/**
 * Whether the last of some of a text's `words` is a question's. "In", "or", "ok" and "me" right after
 * a name are states.
 */
function isLastAsking(words: readonly Word[], some: readonly Word[], to: number): boolean {
  const { text: word, n } = some[to - 1]!;
  if (!isAsking(word)) return false;
  if (to < 2) return true;
  const last = words[n - 1]!.text;
  // The "I" of "Fern Hollow R-I" is a number.
  if (word === 'i' && last.length === 1) return false;
  const isAfterName = !isAsking(last) || SCHOOL.test(last) || last === 'in';
  return !(isAfterName && (SCHOOL.test(word) || (word.length === 2 && stateNamed(word) !== null)));
}

/** What is left of `some` of a text's words without all that a question can have at its ends. */
function leastOf(
  words: readonly Word[],
  some: readonly Word[],
  say: (some: readonly Word[], without?: number) => string,
  isNobody: (some: readonly Word[], of: Subject) => boolean,
): { least: Reading[]; kept: readonly Word[] } {
  let from = 0;
  let to = some.length;
  for (let pass = 0; pass < PASSES; pass++) {
    const was = to - from;
    while (from < to && isFirstAsking(some, from)) from++;
    while (to > from && isLastAsking(words, some, to)) to--;
    const after = cutsAfter(some.slice(from, to));
    // The "school" before what is asked is the name's.
    to = from + (after.phrase.startsWith('school ') ? (after.open ?? after.to) : after.to);
    from += cutsBefore(some.slice(from, to)).at;
    if (to - from === was) break;
  }
  // "A" and "the" are read over where a name starts with them.
  const [article, start] = [some[from - 1], some[from]];
  if (from < to && article?.n === start!.n - 1 && /^(?:a|the)$/u.test(article.text)) from--;
  const kept = some.slice(from, to);
  const [first, last] = [kept[0], kept.at(-1)];
  if (first === undefined || last === undefined) return { least: [], kept };
  const isIn = new Set(kept);
  const asked = words.filter((word) => !isIn.has(word));
  const [head, tail] = [asked.filter(({ n }) => n < first.n), asked.filter(({ n }) => n > first.n)];
  const subject = subjectOf(lineOf(head), lineOf(tail));
  const named = kept.filter(({ text }) => !NAMES_NONE.has(text));
  // One word left of a sentence is no name ("how does this work"), but where a school is asked for.
  const isName =
    asked.length === 0 || last.text === 'school' || ABOUT.test(`${lineOf(head)} | ${lineOf(tail)}`);
  if (named.length < (isName ? 1 : 2) || (asked.length > 0 && isNobody(kept, subject)))
    return { least: [], kept };

  const after = tail.filter(({ n }) => n > last.n);
  // What makes it another school, before it and after it.
  const [ahead, behind] = [Number(isPartBefore(head)), partAfter(words, last.n + 1)];
  const whole = [...head.slice(head.length - ahead), ...kept, ...after.slice(0, behind)];
  const isLess = (name: readonly Word[]): boolean =>
    name[0]!.n > whole[0]!.n || (behind > 0 && name.at(-1)!.n < whole.at(-1)!.n);
  const least: Reading[] = [];
  const add = (name: readonly Word[], pairs: Partial<Reading> = {}, without = 0): void => {
    const less = isLess(name) ? { said: say(whole), isLess: true } : {};
    const text = say(name, without);
    least.push({ ...PLAIN, name: text, said: text, subject, ...less, ...pairs });
  };
  // The words next to the name that names have too go first: "Open | Meadow".
  for (const n of ownIn([...head].reverse())) {
    const [one, two] = [head.at(-n), n > 1 ? head.at(1 - n) : first];
    add([...head.slice(-n), ...kept], { first: [one!.text, two!.text] });
  }
  // A name ends with its "School": "Pine Hollow | Day School | will".
  const end = after.findIndex(({ text }) => SCHOOL.test(text)) + 1;
  for (const n of ownIn(after.slice(0, end || undefined))) {
    const [one, two] = [n > 1 ? after[n - 2] : last, after[n - 1]];
    add([...kept, ...after.slice(0, n)], { last: [one!.text, two!.text] });
  }
  add(kept, {}, subject === 'day' && tail.length > 0 ? extraIn(kept) : 0);
  // "Pine Hollow High Two Rivers | school tomorrow".
  const rest = kept.slice(0, -1);
  const isTwice = SAYS_SCHOOL.test(` ${lineOf(rest)}`);
  if (last.text === 'school' && (isTwice || stateNamed(rest.at(-1)?.text ?? '') !== null))
    add(rest);
  return { least, kept };
}

interface Gap {
  readonly from: number;
  readonly to: number;
  /** It says "closed" or the like, which no name has in it. */
  readonly closes: boolean;
}

/**
 * Where a question can be between the name and its place, what closes and the longest first: "Pine
 * Hollow High | closed tomorrow in | Two Rivers", and not "Pine Hollow | Open | Doors closed ...".
 */
function gapsIn(words: readonly Word[], at: number, end: number): Gap[] {
  const line = ` ${lineOf(words.slice(at, end))}`;
  return (
    [...line.matchAll(BETWEEN)]
      .map(({ 0: phrase, index }) => {
        // The "school" before what it does is the name's: "Pine Hollow School | closing".
        const own = Number(/^ school closing\b/u.test(phrase));
        const from = at + (index === 0 ? 0 : counted(line.slice(0, index))) + own;
        let to = from + counted(phrase) - own;
        // Right after what is asked, "or" and "ok" are no states: "open tomorrow or".
        if (!ENDS_AT.test(phrase)) while (to < end && SMALL.has(words[to]!.text)) to++;
        return { from, to, closes: CLOSES.test(phrase) };
      })
      // What is before it names a school: "how many snow days | has open" does not.
      .filter(({ from }) =>
        words.slice(at, from).some(({ text }) => !isAsking(text) || SCHOOL.test(text)),
      )
      .sort((a, b) => Number(b.closes) - Number(a.closes) || b.to - b.from - (a.to - a.from))
      .slice(0, GAPS_MOST)
  );
}

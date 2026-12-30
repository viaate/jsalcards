/**
 * The words of /developers/ (developers.html, vite.developers.config.ts), the page for people whose
 * own program asks the Snowlight API (docs/open-api.md). Only the build reads this file, so no
 * script of the site carries it; what the page's own script says is in copy-developers-keys.ts and
 * copy-developers-use.ts. The same rules hold here as in src/copy.ts, and `npm run lint:copy` reads
 * this file as the site's copy (scripts/check-copy.mjs COPY_MODULES).
 *
 * Every number comes from the API's own table (api/src/open/plans.ts). The names of parameters and
 * fields, the addresses and the answers are no words: the build puts them in (tools/developers-page.ts).
 */

import { ASKS_A_DAY, FINDS_A_DAY, PLANS } from '../../api/src/open/plans.ts';
import { format } from './copy-format.ts';
import { pagesCopy } from './copy-pages.ts';
import { askAddress } from './pages/slug.ts';

/** Recursively freezes an object graph so no string can be changed at runtime. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((value as Record<PropertyKey, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

const { calls, a_minute, finds_a_day } = PLANS.free;

export const developersCopy = /* @__PURE__ */ deepFreeze({
  title: 'For developers',
  description: `Ask Snowlight which schools are closed, from your own program. ${format.number(calls)} calls a month are free.`,
  intro: `Ask Snowlight which schools are closed, from your own program. ${format.number(calls)} calls a month are free.`,
  /** docs/ask.md: /ask, which has no key. */
  noKey:
    'To ask about one school by its name, no key is needed. Give your program a user agent of its own: some that a language sends by itself are turned away.',
  noKeyAt: `Example: ${askAddress('Hollywood Senior High')}&state=ca&format=json`,
  copy: 'Copy',

  keys: {
    heading: 'Your keys',
    /** Signed out: the page has no log in of its own. */
    out: 'You need a key. Log in on the map first, then come back here.',
    open: 'Open the map',
    noScript: 'Your browser has scripts turned off. Turn them on to make a key.',
  },

  first: {
    heading: 'Your first call',
    /** Over the button that makes the call from the page; without a script none of it shows. */
    tryLead: 'See if your key works. The button makes the call in the box below.',
    tryKey: 'Paste your key',
    /** In the field's place while a key just made is shown. */
    tryFresh: 'This uses the key you just made.',
    try: 'Try it',
    /** api/src/open/plans.ts PRICES.closings. */
    tryCost: 'It counts as one call.',
    /** Over what the API answered, as it came. */
    trySent: 'What we sent back',
    /** Over the call to copy, where the key's place is marked. */
    lead: 'In a terminal: put your key in the blue box, then run this. It asks about a whole state.',
    /** Under it: PowerShell has another program by the name curl. */
    windows: 'Windows: type curl.exe instead of curl.',
  },

  ask: {
    heading: 'What you can ask',
    lead: 'The schools and districts here are made up.',
    school: 'One school',
    district: 'One district',
    state: 'A whole state',
    find: 'Find an id',
    /** Over its answer: api/src/open/find.ts. */
    findMore: 'Type the name the way you say it. You can add the town.',
    /** Over what can stand after a question. */
    add: 'You can add',
    day: 'Only that day.',
    fresh: 'Our newest reading. It costs the same.',
    wrong: 'If something is wrong, the answer says what to do and how long to wait.',
  },

  /** What each word of an answer means; the word itself stands before it. */
  words: {
    heading: 'What the words mean',
    /** For a district: api/src/open/answer.ts Reports.word. */
    listed:
      'What a list we read said. For a district: more than half of its schools, and no school says anything else.',
    some_schools: 'Half or fewer of the district’s schools have a report, or the reports differ.',
    no_report: 'No list we read named the school. It doesn’t mean the school is open.',
    too_early: 'We can’t say yet. Monday’s closings start to show on Sunday.',
    read_at:
      'When we last finished reading. We go around every 5 minutes. In the middle of the day and at night, a single list can be half an hour older.',
    next_due: 'When it makes sense to ask again.',
    holidays: 'We don’t know holidays or breaks.',
  },

  limits: {
    heading: 'Limits',
    month: `${format.number(calls)} calls a month`,
    monthMore: 'One question is one call. They start over on the 1st.',
    minute: `${format.number(a_minute)} calls a minute`,
    minuteMore: 'Searches count here too.',
    finds: `${format.number(finds_a_day)} searches for an id a day`,
    findsMore: 'They cost no calls.',
    everyone: `${format.number(ASKS_A_DAY)} calls and ${format.number(FINDS_A_DAY)} searches a day for everyone together`,
    everyoneMore: 'If they run out, ask again tomorrow.',
    ours: 'If we can’t answer, the call is not counted.',
    oursMore: 'An id that nobody has does count.',
    /** The daily sweep, api/src/open/keys.ts sweepOpen: by account, whichever key was used. */
    unused: 'If you use none of your keys for a year, we delete them.',
  },

  rules: {
    heading: 'Rules',
    name: 'Say the closings come from Snowlight, and link to snowlightmap.com.',
    sell: 'Don’t sell them or pass on whole lists.',
    safety: 'Don’t use them to decide if a trip or a building is safe. Ask the school.',
    key: 'Keep your key out of web pages and shared code. Anyone who has it can use up your calls.',
  },

  same: {
    heading: 'What stays the same',
    body: 'In version 1 we add new fields, but never rename or remove one. If version 1 ends, we say so here first.',
  },

  map: pagesCopy.liveMap,
  privacy: pagesCopy.privacy,
  terms: pagesCopy.terms,
});

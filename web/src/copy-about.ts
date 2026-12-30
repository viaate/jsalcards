/**
 * The words of /about/ (pages/about.ts), the plain page that says what Snowlight is, for a person
 * and for a search engine or an AI tool asked what "Snowlight Map" is. Only the build reads this
 * file (the page itself, the lists' footers and the front page's link to it), so no script the site
 * ships carries it. The same rules hold here as in src/copy.ts, and `npm run lint:copy` reads this
 * file as the site's copy (scripts/check-copy.mjs COPY_MODULES), with one exception, which is what
 * this page is for: it says where the closings and the chance come from, in general words and
 * naming no list's owner. None of the school pages says it (docs/school-pages.md).
 *
 * Every sentence is a fact of the code (tests/about-page.test.ts names where each number is from):
 * what is read and how often, docs/live.md; what the chance is made from, docs/predict.md and the
 * page "How Snowlight guesses" (copy-how.ts). No number stands here that a new directory changes:
 * the build fills the count of schools in.
 */

import { copy } from './copy.ts';
import { format } from './copy-format.ts';
import { ASK } from './pages/slug.ts';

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

/** What people call the site besides its name: its address, read aloud. */
const MAP_NAME = 'Snowlight Map';

export const aboutCopy = /* @__PURE__ */ deepFreeze({
  mapName: MAP_NAME,
  /** The page's heading, and the front page's link to it. */
  heading: `What is ${MAP_NAME}?`,
  description: `${MAP_NAME} is a free live map of school closings, delays and remote days in the US. Each school also gets a chance of a snow day.`,
  what: `${copy.appName} is a free live map of school closings, delays and remote days in the US. It is also called ${MAP_NAME}, and it is at snowlightmap.com.`,
  closings: {
    heading: 'Where the closings come from',
    lines: [
      'News stations, school systems and states post closings on their websites. Snowlight reads those sites and shows the closings on the map.',
      'Visitors can’t send in closings, so Snowlight is not crowdsourced.',
      'Snowlight checks most sites every 5 minutes from 4 to 9 AM and from 6 to 11 PM local time. It checks that often all day where a weather alert could close schools. At other times it checks about every 30 minutes.',
      'Some closings can be missing. Not every school posts its closings where Snowlight can read them.',
    ],
  },
  chance: {
    heading: 'What the snow day chance is',
    lines: [
      'The chance is Snowlight’s guess about whether a school will have no school that day. A 30% chance means about 3 in 10 days like that have no school.',
      'It is made from winter weather alerts and the National Weather Service forecast. It also uses what schools did on days like that in past winters.',
      'A guess is not your school’s word, so always check with your school.',
      'On weekends, holidays and breaks there is often no chance yet. Your school’s page then says when the next one shows.',
    ],
  },
  find: {
    heading: 'How to find your school',
    lines: [
      'On the live map, type your school, city or ZIP code. Or pick your state from the list.',
      'Schools in Alaska and Hawaii are not on the map yet.',
    ],
    ask: `Or ask for one school’s answer in plain words: open ${ASK}?q= with its name, city and state at the end, and a plus sign for each space. For example:`,
  },
  /** The plain pages and lists, each as a link that works, for a program that follows links alone. */
  tools: {
    heading: 'Links for apps and other tools',
    lines: [
      'Each address here is a plain page or list. It needs no script and no key.',
      'Open it as it is, with nothing added. Snowlight makes each one again every few minutes.',
      'The closings and chances on a page are at most 90 minutes older than the page. Each part says when it was updated.',
    ],
    /** One district's file of schools by their NCES ids. */
    ids: 'One district’s schools, by their id numbers',
    sitemap: 'Every page, as a sitemap',
  },
  accounts: { heading: 'Our accounts' },
});

/** How many schools the map has, and where: "The map has 118,364 public and private schools in ...". */
function schools(count: number, states: number): string {
  const where =
    states === 49
      ? 'the 48 connected states and Washington, DC'
      : `${format.number(states)} ${states === 1 ? 'state' : 'states'}`;
  return `The map has ${format.number(count)} public and private schools in ${where}. Each school also gets a chance of a snow day.`;
}

/** The page's title: "What is Snowlight Map? | Snowlight". */
function title(): string {
  return `${aboutCopy.heading} | ${copy.appName}`;
}

export const aboutFormat = /* @__PURE__ */ deepFreeze({ schools, title });

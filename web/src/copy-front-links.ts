/**
 * The words of the front page's own links, in the page as it is served (index.html's #links) and
 * shown as rows of the menu (ui/MenuPanel.svelte): each is named by the page it opens. With them,
 * what the page says of itself to others alone: to a search engine, and to a phone that shows a
 * preview of its link. Only the build reads this file (vite.config.ts), so the map's first script
 * ships none of them. The same rules hold here as in src/copy.ts, and `npm run lint:copy` reads
 * this file as the site's copy.
 */
import { copy } from './copy.ts';
import { answerCopy } from './copy-answer.ts';
import { aboutCopy } from './copy-about.ts';
import { legalLinksCopy } from './copy-legal-links.ts';
import { findCopy, pagesCopy } from './copy-pages.ts';
import { snowDayCopy } from './copy-snow-day.ts';

export const frontLinksCopy = Object.freeze({
  /** To /schools/, the list of every state, its districts and its schools. */
  schools: pagesCopy.schoolsByState,
  /** To /?how, the page that says where the chance comes from (copy-how.ts). */
  how: legalLinksCopy.how,
  /** To /about/, the page that says what the site is (copy-about.ts). */
  about: aboutCopy.heading,
  /** The rest of the main heading, after the site's name, and the heading of the map in words. */
  headline: answerCopy.headline,
  answerHeading: answerCopy.heading,
  /**
   * What the map in words (index.html's #words) says besides its answer: what the site is and how
   * to find a school; and to a reader that runs no script (.plain-words), where the closings and
   * the chance come from, how often they are read, and the other way to find one: an AI assistant
   * often opens this page alone. The same facts as /about/ and /llms.txt (pages/site-files.ts), and
   * no digit in them: nothing in the page before the live files load may look like data
   * (e2e/shell.spec.ts).
   */
  what: aboutCopy.description,
  source:
    'News stations, school systems and states post the closings. Snowlight checks most of their sites every five minutes in the morning and evening, and about every half hour at other times. The chance is a guess from the National Weather Service forecast, weather alerts and past winters.',
  /** To /about/ too, for that reader: /?how is a page of the map, which needs its script. */
  sourcePage: 'Where closings and chances come from',
  page: 'Each school has its own page with its latest status, its chance of no school and when each was updated. Example:',
  pageOne: 'A school’s page',
  /** To /snow-day-chance/ (copy-snow-day.ts). */
  chancePage: snowDayCopy.link,
  find: 'To find a school, pick its state, then its district:',
  byName:
    'A list by name has each school’s page: snowlightmap.com/schools/<two letters of the state>/names/<first two letters of the name>.txt, all in small letters. Example:',
  byNameOne: 'A list by name',
  guide: findCopy.guide,
  /** The site's other name, for a search engine alone (index.html's WebSite block). */
  mapName: aboutCopy.mapName,
  /**
   * The title under the picture when somebody texts the site's link (index.html's og:title). It is
   * the same on every day and for every school a link opens, so it says no chance and no closing.
   */
  previewTitle: `${copy.appName}: see if school is closed`,
  /** The words in that picture (scripts/build-share-card.mjs; run it again after changing them). */
  previewPicture: 'Snow day?',
});

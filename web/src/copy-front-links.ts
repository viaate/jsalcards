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
import { pagesCopy } from './copy-pages.ts';
import { snowDayCopy } from './copy-snow-day.ts';
import { ASK, ASK_EXAMPLE, askAddress } from './pages/slug.ts';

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
   * What the map in words (index.html's #words) says besides its answer. First, to a reader that
   * runs no script (.plain-words): how to ask about one school, and how
   * the site knows what it says; then, for everyone, what the site is and how to find a school. The same
   * facts as /about/ and /llms.txt (pages/site-files.ts), and no digit in them: nothing in the page
   * before the live files load may look like data (e2e/shell.spec.ts).
   */
  ask: `To check one school, district, town or ZIP code, open ${ASK}?q= with its name and state at the end, and a plus sign for each space. It says what is posted there and the chance of a snow day.`,
  askOne: `Example: ${/* @__PURE__ */ askAddress(ASK_EXAMPLE)}`,
  covers:
    'Snowlight covers public and private schools and checks most sites every five minutes in the morning and the evening. Closings come from the websites of news stations, school systems and states. The chance comes from weather alerts, the forecast and past winters:',
  /** To /snow-day-chance/ (copy-snow-day.ts). */
  chancePage: snowDayCopy.link,
  what: aboutCopy.description,
  find: 'To find a school, pick its state, then its district:',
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

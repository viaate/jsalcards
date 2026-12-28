/**
 * The words of the front page's own links, in the page as it is served (index.html's #links) and
 * shown as rows of the menu (ui/MenuPanel.svelte): each is named by the page it opens. Only the
 * build reads this file (vite.config.ts), so the map's first script ships none of them. The same
 * rules hold here as in src/copy.ts, and `npm run lint:copy` reads this file as the site's copy.
 */
import { aboutCopy } from './copy-about.ts';
import { legalLinksCopy } from './copy-legal-links.ts';
import { pagesCopy } from './copy-pages.ts';

export const frontLinksCopy = Object.freeze({
  /** To /schools/, the list of every state, its districts and its schools. */
  schools: pagesCopy.schoolsByState,
  /** To /?how, the page that says where the chance comes from (copy-how.ts). */
  how: legalLinksCopy.how,
  /** To /about/, the page that says what the site is (copy-about.ts). */
  about: aboutCopy.heading,
  /** The site's other name, for a search engine alone (index.html's WebSite block). */
  mapName: aboutCopy.mapName,
});

/**
 * /about/, the plain page that says what Snowlight is (its words: copy-about.ts), in the frame of
 * the lists (render.ts): for a person who wonders, and for a search engine or an AI tool asked what
 * "Snowlight Map" is. Its JSON-LD names the site as an organization, with its other name and its own
 * accounts. It loads no script. Once the page for developers is there, it is the one page that links
 * to it (docs/open-api.md).
 *
 * It is apart from render.ts, which the school pages' live refresh bundles: that carries none of it.
 */

import { aboutCopy, aboutFormat } from '../copy-about.ts';
import { developersCopy } from '../copy-developers.ts';
import { developersKeysCopy } from '../copy-developers-keys.ts';
import { copy } from '../copy.ts';
import { legalLinksCopy } from '../copy-legal-links.ts';
import { findCopy, findFormat, pagesCopy, stateFormat } from '../copy-pages.ts';
import { shortKey } from './changes.ts';
import { escapeHtml, isoOf, page, row, rowList } from './render.ts';
import type { ExampleSchool } from './render.ts';
import {
  ABOUT_PATH,
  ASK,
  ASK_EXAMPLE,
  ASK_EXAMPLES,
  INDEX_PATH,
  SITE,
  SNOW_DAY_PATH,
  askAddress,
} from './slug.ts';

/** The site's own accounts: the service, the name there, and its address. */
export const ACCOUNTS = [
  { service: 'Instagram', name: '@snowlightmap', url: 'https://www.instagram.com/snowlightmap/' },
  { service: 'TikTok', name: '@snowlightmap', url: 'https://www.tiktok.com/@snowlightmap' },
  { service: 'X', name: '@SnowlightMap', url: 'https://x.com/SnowlightMap' },
] as const;

/** The site's mark, a square of 512 pixels (public/icons/). */
export const LOGO_PATH = '/icons/icon-512.v2.png';

/** What the page counts: the directory's schools, and its states (DC as one). */
export interface AboutCounts {
  readonly schools: number;
  readonly states: number;
}

/** The page for people whose own program asks us, a build of its own (vite.developers.config.ts). */
export const DEVELOPERS_PATH = '/developers/';
/** What this page says of it, once it is there (tools/developers-page.ts openApiOn). */
const DEVELOPERS = [developersCopy.title, developersCopy.intro, developersKeysCopy.make] as const;

/** What of the page counts as a change of it (changes.ts): every word on it, its count too. */
export function aboutKey(
  { schools, states }: AboutCounts,
  example: ExampleSchool | null,
  developers: boolean,
): string {
  return shortKey([
    aboutCopy,
    aboutFormat.schools(schools, states),
    toolRows(example),
    ACCOUNTS,
    ...(developers ? DEVELOPERS : []),
  ]);
}

/**
 * The plain pages and lists as rows, each with its whole address under its name, for a reader that
 * keeps a page's words and drops its links: /ask and two questions put to it, then the example
 * school's state, its lists by name and by id, the sitemap and the guide.
 */
function toolRows(example: ExampleSchool | null): string[] {
  const { ids, sitemap } = aboutCopy.tools;
  const own = (path: string, name: string): string => row(path, name, `${SITE}${path}`, '');
  return [
    row(ASK, findCopy.askOne, ASK, ''),
    ...ASK_EXAMPLES.slice(1).map((question) =>
      row(askAddress(question), question, askAddress(question), ''),
    ),
    ...(example === null
      ? []
      : [
          own(example.path, example.name),
          own(example.statePath, stateFormat.heading(example.state)),
          own(example.namesPath, findFormat.listIn(example.state, example.start)),
          own(example.idsPath, ids),
        ]),
    own('/sitemap.xml', sitemap),
    own('/llms.txt', findCopy.guide),
  ];
}

/**
 * The page; `modified` is when it last really changed (changes.ts), or null where unknown.
 * `developers` is whether the page for developers is there to link to.
 */
export function aboutPage(
  counts: AboutCounts,
  example: ExampleSchool | null,
  modified: Date | null,
  css: string,
  developers: boolean,
): string {
  const { closings, chance, find, tools, accounts } = aboutCopy;
  const [title, intro, make] = DEVELOPERS;
  const words = (lines: readonly string[]): string =>
    lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
  const heading = (text: string): string => `<h2>${escapeHtml(text)}</h2>`;
  const site = `${SITE}/`;
  const us = { '@id': `${site}#organization` };
  return page(
    {
      path: ABOUT_PATH,
      title: aboutFormat.title(),
      description: aboutCopy.description,
      crumbs: [],
      here: aboutCopy.heading,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'AboutPage',
            url: `${SITE}${ABOUT_PATH}`,
            ...(modified === null ? {} : { dateModified: isoOf(modified) }),
            publisher: us,
            about: us,
          },
          {
            '@type': 'Organization',
            ...us,
            name: copy.appName,
            alternateName: aboutCopy.mapName,
            url: site,
            logo: `${SITE}${LOGO_PATH}`,
            sameAs: ACCOUNTS.map(({ url }) => url),
          },
        ],
      },
      body: [
        `<h1>${escapeHtml(aboutCopy.heading)}</h1>`,
        words([aboutCopy.what, aboutFormat.schools(counts.schools, counts.states)]),
        heading(closings.heading),
        words(closings.lines),
        // Where the front page says how the chance is made, for a reader that runs no script.
        `<h2 id="chance">${escapeHtml(chance.heading)}</h2>`,
        words(chance.lines),
        rowList(
          [
            row(`${SNOW_DAY_PATH}#how`, legalLinksCopy.how, null, ''),
            row(SNOW_DAY_PATH, pagesCopy.snowDays, null, ''),
          ],
          true,
        ),
        heading(find.heading),
        words(find.lines),
        `<p>${escapeHtml(find.ask)} <a href="${askAddress(ASK_EXAMPLE)}" rel="nofollow">${askAddress(ASK_EXAMPLE)}</a></p>`,
        rowList(
          [
            row('/', pagesCopy.liveMap, null, ''),
            row(INDEX_PATH, pagesCopy.schoolsByState, null, ''),
          ],
          true,
        ),
        `<h2 id="tools">${escapeHtml(tools.heading)}</h2>`,
        words(tools.lines),
        rowList(toolRows(example), false),
        heading(accounts.heading),
        rowList(
          ACCOUNTS.map(({ service, name, url }) => row(url, service, name, '')),
          true,
        ),
        ...(developers
          ? [heading(title), words([intro]), rowList([row(DEVELOPERS_PATH, make, null, '')], true)]
          : []),
      ].join(''),
    },
    css,
  );
}

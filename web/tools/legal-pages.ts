import type { Plugin } from 'vite';

import { copy } from '../src/copy.ts';
import { legalCopy, type LegalDocName } from '../src/copy-legal.ts';
import { supportCopy } from '../src/copy-support.ts';

/**
 * privacy.html, terms.html and support.html in a build without the waitlist (since go-live, the site's own
 * build): each a small page that sends the visitor to the map's own page for it (?privacy,
 * ?terms, ?support; src/app/legal.ts shows the words there), so an older link to either
 * address still answers, and the App Store's page of the app can name /support. The waitlist's build writes its own privacy.html (tools/waitlist.ts), so
 * this one writes nothing there.
 */
export const LEGAL_PAGES: readonly ShortPage[] = ['privacy', 'terms', 'support'];

/** A page with a short address of its own. */
export type ShortPage = LegalDocName | 'support';

/** Each page's title. */
export const SHORT_TITLES: Readonly<Record<ShortPage, string>> = {
  privacy: legalCopy.pages.privacy.title,
  terms: legalCopy.pages.terms.title,
  support: supportCopy.title,
};

/** `&`, `<`, `>` and `"` as HTML writes them, for words put in the page. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');
}

/** The page for `name` in a build whose base path is `base`. */
export function legalPageHtml(name: ShortPage, base: string): string {
  const title = escapeHtml(SHORT_TITLES[name]);
  const site = escapeHtml(copy.appName);
  const to = escapeHtml(`${base}?${name}`);
  return [
    '<!doctype html>',
    '<html lang="en">',
    '  <head>',
    '    <meta charset="utf-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1" />',
    '    <meta name="color-scheme" content="dark" />',
    `    <title>${title} | ${site}</title>`,
    `    <meta http-equiv="refresh" content="0; url=${to}" />`,
    `    <link rel="canonical" href="${to}" />`,
    '    <style>',
    '      body { margin: 0; padding: 32px 16px; background: #000; color: #fff;',
    '        font: 16px/1.5 system-ui, sans-serif; }',
    '      a { color: #fff; }',
    '    </style>',
    '  </head>',
    '  <body>',
    `    <p><a href="${to}">${title}</a></p>`,
    '  </body>',
    '</html>',
    '',
  ].join('\n');
}

/** The Vite plugin: writes the pages beside index.html, only when `on` (no waitlist). */
export function legalPages(on: boolean): Plugin {
  let base = '/';
  return {
    name: 'snowlight:legal-pages',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    generateBundle() {
      if (!on) return;
      for (const name of LEGAL_PAGES) {
        this.emitFile({
          type: 'asset',
          fileName: `${name}.html`,
          source: legalPageHtml(name, base),
        });
      }
    },
  };
}

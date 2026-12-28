import type { Plugin } from 'vite';

import { keepAppStore, type GetPageSettings } from './get-page.ts';
import { dropComments } from './page-comments.ts';

/** Where the built page goes, so that /join/ answers on the site's host. */
export const JOIN_FILE = 'join/index.html';

/**
 * The invite page (join.html, vite.join.config.ts): its App Store link, only in a build that knows
 * the app's page there (tools/get-page.ts), without the comments for its readers, and written to
 * JOIN_FILE.
 */
export function joinPage(settings: GetPageSettings): Plugin {
  return {
    name: 'snowlight:join-page',
    enforce: 'post',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => dropComments(keepAppStore(html, settings.appStoreUrl)),
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const page = bundle['join.html'];
        if (page === undefined) throw new Error('join-page: the build has no join.html');
        page.fileName = JOIN_FILE;
      },
    },
  };
}

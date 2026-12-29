/**
 * The front page's answer, written into the built index.html: whether schools are closed today or
 * tomorrow, and the chance of a snow day (src/pages/answer.ts makes it with the school pages).
 *
 * Every build has other words, so they go in last, once the service worker is written: its list
 * names index.html by the content the page has without them, and stays the same from one build to
 * the next (tests/front-answer.test.ts). With the words in it, each build would be a new worker,
 * and every open page would load itself again. The copy the worker keeps has the words of the day
 * it was kept, which the page takes out itself once they are too old (index.html, #words).
 *
 * A build with no school pages (the locked site, a preview under another path, a build without
 * data) has no words to write, and its page keeps the marker.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { Plugin, ResolvedConfig } from 'vite';

/** Where the words go in index.html. */
export const ANSWER_MARK = '<!-- answer -->';

/** What the school pages' build hands on, from one plugin to the other. */
export interface FrontWords {
  /** The paragraph; '' where there is none. */
  markup: string;
}

/** The page with the paragraph in the marker's place. */
export function withAnswer(html: string, markup: string): string {
  if (markup === '') return html;
  const at = html.indexOf(ANSWER_MARK);
  if (at < 0) throw new Error('front answer: index.html has no place for the answer');
  return html.slice(0, at) + markup + html.slice(at + ANSWER_MARK.length);
}

/** The Vite plugin: the last of all, after the worker's. */
export function frontAnswer(front: FrontWords): Plugin {
  let config: ResolvedConfig | null = null;
  return {
    name: 'snowlight:front-answer',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    buildStart() {
      front.markup = '';
    },
    closeBundle: {
      sequential: true,
      order: 'post',
      handler() {
        if (config?.build.ssr !== false || front.markup === '') return;
        const file = path.join(path.resolve(config.root, config.build.outDir), 'index.html');
        // A build of one script alone (src/search/tests/bundle.test.ts) writes no page.
        if (!existsSync(file)) return;
        writeFileSync(file, withAnswer(readFileSync(file, 'utf8'), front.markup));
      },
    },
  };
}

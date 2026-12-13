/**
 * A panel's code, loaded when it is first needed, so that one lost request
 * never keeps it out for as long as the page is open.
 *
 * A browser keeps a module that failed to download as failed, with every
 * module that imports it, for as long as the page is open: Chromium asks
 * again neither for it nor for a module that imports it, and the same goes
 * for a module preload that failed, which Vite's preload helper adds for each
 * file of a module's chunks as it imports it. So the files of the module's
 * chunks that the page may not have yet (tools/chunk-url.ts chunkFiles) are
 * fetched first, each again after a failed or stalled download (lateFiles in
 * late-formats.ts, as the formatters are), and the module is imported,
 * through the build's own import, only once each has come into the browser's
 * cache.
 *
 * Its style sheets are named only once the chunks are written, so Vite's
 * helper adds them as the module is imported, and asks for none of them again:
 * one that fails fails the import, and a later import of the module would go
 * on without it. So the sheets the first import adds are kept, and before a
 * later try imports the module again (app/tries.ts), one that failed is added
 * again and waited for, as is one still loading. A module the browser keeps
 * failed all the same fails each later try at once, asking for nothing: its
 * own request failed after its files had come (a worker stopped as it
 * answered, or a server that has the browser ask again for a file it has),
 * and nothing but a new page has it, so the page loads again, once in the
 * tab's session (index.html snowlightLost).
 */

import { lateFiles } from './late-formats';
import { tries } from './tries';
import type { TryTimes } from './tries';

/** A style sheet the module's import added, and whether it has loaded (false: it failed). */
interface Sheet {
  readonly link: HTMLLinkElement;
  readonly loaded: Promise<boolean>;
}

function watchSheet(link: HTMLLinkElement): Sheet {
  return {
    link,
    loaded: new Promise((resolve) => {
      link.addEventListener('load', () => {
        resolve(true);
      });
      link.addEventListener('error', () => {
        resolve(false);
      });
    }),
  };
}

/**
 * Settles once every sheet has loaded: one that failed is added again in its
 * place (a new element, which the browser fetches afresh), once, whichever
 * try gets to it first. Rejects when a sheet fails again.
 */
async function restyle(sheets: Sheet[]): Promise<void> {
  await Promise.all(
    sheets.map(async (sheet, i) => {
      if (await sheet.loaded) return;
      if (sheets[i] === sheet) {
        const again = watchSheet(sheet.link.cloneNode() as HTMLLinkElement);
        sheets[i] = again;
        sheet.link.replaceWith(again.link);
      }
      const current = sheets[i];
      if (current !== undefined && !(await current.loaded)) {
        throw new Error(`Snowlight: the style sheet ${current.link.href} did not load`);
      }
    }),
  );
}

export interface LateCodeOptions {
  /** Stops the tries: the page has gone. */
  readonly signal?: AbortSignal;
  readonly times?: TryTimes;
  /** Settles once each file has come; by default fetched until it has (lateFiles). */
  readonly fetchFiles?: (files: readonly string[]) => Promise<unknown>;
  /** Where Vite's helper adds the module's style sheets: the page's head. */
  readonly head?: HTMLElement;
  /**
   * Hears that the module is lost to the page: a later try failed with every style sheet in, so
   * its own request failed after its files had come. By default the page loads again, once in
   * the tab's session (index.html snowlightLost).
   */
  readonly lost?: (error: unknown) => void;
}

/**
 * The function that loads the module `load` imports, whose chunks' files are
 * `files`: the same promise for every call, which brings the module once a try
 * has. While the module cannot be had, the tries go on, each wait doubling up
 * to a while (app/tries.ts TRY_TIMES), until it is in or `signal` stops them;
 * none is kept failed (a `fetchFiles` that rejects is asked again at the next
 * call).
 */
export function lateCode<T>(
  files: readonly string[],
  load: () => Promise<T>,
  options: LateCodeOptions = {},
): () => Promise<T> {
  const {
    signal,
    times,
    fetchFiles = (urls) => lateFiles(urls, undefined, signal),
    lost = (error) => {
      self.snowlightLost(error);
    },
  } = options;
  let held: Promise<T> | null = null;
  let sheets: Sheet[] = [];
  const attempt = async (count: number): Promise<T> => {
    if (count > 0) {
      await restyle(sheets);
      // Every sheet is in, and Vite's helper adds none again: a failure now is the module's own
      // request, which the browser keeps failed.
      return load().catch((error: unknown) => {
        lost(error);
        throw error;
      });
    }
    // The sheets the build's import adds to the head, as it is called.
    const head = options.head ?? document.head;
    const before = new Set(head.children);
    const loading = load();
    sheets = [...head.children]
      .filter(
        (element): element is HTMLLinkElement =>
          !before.has(element) &&
          element instanceof HTMLLinkElement &&
          element.rel === 'stylesheet',
      )
      .map(watchSheet);
    return loading;
  };
  return () => {
    if (held === null) {
      const made = fetchFiles(files).then(() => {
        const attempts = tries(attempt, times);
        signal?.addEventListener('abort', attempts.stop);
        return attempts.won;
      });
      held = made;
      // Kept only while it can still bring the module: a next call starts again.
      made.catch(() => {
        if (held === made) held = null;
      });
    }
    return held;
  };
}

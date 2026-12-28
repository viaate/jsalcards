/**
 * A panel's code, loaded when it is first needed, so that one lost request
 * never keeps it out for as long as the page is open.
 *
 * Some browsers keep a module that failed to download as failed, with every
 * module that imports it, for as long as the page is open (Chromium 141 does;
 * Chromium 159 asks for it again at the next import), and the same goes for a
 * module preload that failed, which Vite's preload helper adds for each file
 * of a module's chunks as it imports it. So, for every browser, the files of the module's
 * chunks that the page may not have yet (tools/chunk-url.ts chunkFiles) are
 * fetched first, each again after a failed or stalled download, or a
 * server's error (lateFiles in late-formats.ts, as the formatters are; a
 * download still coming is waited for, not asked for again: downloads), and
 * the module is imported, through the build's own import, only once each has
 * come into the browser's cache.
 *
 * Its style sheets are named only once the chunks are written, so Vite's
 * helper adds them as the module is imported, and asks for none of them again:
 * one that fails fails the import, one that never answers holds it, and a
 * later import of the module would go on without it. So the sheets the first
 * import adds are kept, and before a later try imports the module again
 * (app/tries.ts, a try's deadline past or a try failed), each one not loaded
 * yet is added again under an address of its own, beside one still loading,
 * and the first of its links to load is waited for. A module's own request may
 * still fail after its files have come (a worker stopped as it answered, or a
 * server that has the browser ask again for a file it has). Where the browser
 * asks again, the later try brings it; where it keeps the module failed, or
 * the module threw as it ran, which every browser keeps, each later try fails
 * at once, asking for nothing. Nothing but a new page has it then, so the page
 * loads again, though not twice in a row (index.html snowlightLost).
 *
 * Where the page holds something back for a module (the live map, for a past
 * day's), it goes on without it once nothing more of it has come for a while
 * (codeInTime): the module's first requests are left going beside the later
 * ones, so a slow answer to one still counts (`patient`), and a few failures
 * are enough to give it up (`most`).
 */

import { noAnswer } from '../data/files';
import { lateFiles } from './late-formats';
import { TRY_TIMES, tries } from './tries';
import type { TryTimes } from './tries';

/**
 * A style sheet the module's import added: its link, and those added again for it after one
 * failed or went past a try's deadline (app/tries.ts) without loading.
 */
interface Sheet {
  /** Settles once one of its links has loaded; rejects once every one added so far has failed. */
  ready(): Promise<void>;
  /**
   * Adds it again after its last link, under an address of its own (`?retry=<attempt>`), so the
   * browser fetches it afresh rather than join a request that has stalled; unless one of its
   * links has loaded. The links that failed go then; of those still loading, the last stays, and
   * may yet win, and any before it go, so the page never holds more than two of its links. Taking
   * a link out does not call its request off: the browser may keep that going for a while.
   */
  again(attempt: number): void;
}

/**
 * `patient`: of the links still loading, the first stays beside the newest, not the one before it.
 * `heard` hears the sheet come, by whichever link.
 */
function watchSheet(first: HTMLLinkElement, patient: boolean, heard: () => void): Sheet {
  /** Its links in the page, in their order; the one that loaded alone, once one has. */
  let links = [first];
  const failed = new Set<HTMLLinkElement>();
  let loaded = false;
  const waiting = new Set<() => void>();
  const watch = (link: HTMLLinkElement): void => {
    link.addEventListener('load', () => {
      if (loaded) {
        link.remove();
        return;
      }
      loaded = true;
      heard();
      // In: the others for it, failed or still loading, go.
      for (const other of links) if (other !== link) other.remove();
      links = [link];
      for (const hear of [...waiting]) hear();
    });
    link.addEventListener('error', () => {
      failed.add(link);
      for (const hear of [...waiting]) hear();
    });
  };
  watch(first);
  return {
    ready: () =>
      new Promise((resolve, reject) => {
        const hear = (): void => {
          if (loaded) resolve();
          else if (links.every((link) => failed.has(link))) {
            reject(new Error(`Snowlight: the style sheet ${first.href} did not load`));
          } else return;
          waiting.delete(hear);
        };
        waiting.add(hear);
        hear();
      }),
    again(attempt) {
      if (loaded) return;
      const link = first.cloneNode() as HTMLLinkElement;
      const address = new URL(first.href);
      address.searchParams.set('retry', String(attempt));
      link.href = address.href;
      watch(link);
      // Where its rules would have come: after its last link, the cascade as it was (or last in
      // the head, should that link have been taken out of the page).
      const last = links.at(-1);
      if (last?.isConnected === true) last.after(link);
      else first.ownerDocument.head.append(link);
      for (const gone of failed) gone.remove();
      links = [...links.filter((each) => !failed.has(each)), link];
      failed.clear();
      while (links.length > 2) links.splice(patient ? 1 : 0, 1)[0]?.remove();
    },
  };
}

/** A file of this page's build that the server no longer has: a newer build is live. */
class Gone extends Error {}

/** A download a try started, and when the last of its answer came, by `clock`. */
interface Download {
  readonly done: Promise<unknown>;
  heard: number;
  /** Calls its request off. */
  readonly stop: AbortController;
}

/**
 * The way lateCode fetches a module's files (lateFiles' get): the file at `url`, at a try counted
 * from 0, into the browser's cache. A later try joins a download of the file an earlier one
 * started that is still coming: one that has had some of its answer within the last `quiet` ms
 * (TRY_TIMES.deadline, the time a try has before the next is set going beside it), so a slow link
 * downloads each file once. One that has had none for that long (a request that has stalled) is
 * called off, so no stalled request is left holding a connection, and asked for again, past the
 * browser's cache, as lateFiles' own get asks. A server's error, or a wait it asks for, is no
 * answer (data/files.ts noAnswer): the try fails, and the next asks again. So does a file the
 * server says it does not have (Gone), for which only a new page helps, whatever else is still
 * going for it. With `patient`, a file's first request that has gone quiet is not called off but
 * left going beside the later ones, never more than two at a time, and the first of them to bring
 * the file calls the other off; once it starts to come after all, a later try joins it too. Those beside it leave the browser's cache alone (`no-store`): one
 * that asks past it (`reload`) has the browser throw out what the first is still writing there, and
 * its answer would come for nothing.
 * `heard` hears more of a file come: its status, and each piece past the most of it any request
 * before brought, those into the cache and those beside them counted apart. One that starts over
 * brings nothing more until then, so answers that keep stopping are not heard for good. An error is
 * none.
 */
export function downloads(
  fetchImpl: (url: string, init: RequestInit) => Promise<Response> = (url, init) =>
    fetch(url, init),
  clock: () => number = () => performance.now(),
  quiet: number = TRY_TIMES.deadline,
  patient = false,
  heard: () => void = () => undefined,
): (url: string, attempt: number) => Promise<unknown> {
  const going = new Map<string, Download>();
  /** With `patient`, each file's request left going beside the one in `going`. */
  const slow = new Map<string, Download>();
  /** The most of each file one request into the cache, and one beside it, has brought. */
  const furthest = new Map<string, [number, number]>();
  /**
   * What `download` brings. With `patient`, one called off for another has not failed: that other,
   * or a later try, has the file.
   */
  const brought = (download: Download): Promise<unknown> =>
    patient
      ? download.done.catch((error: unknown) => {
          if (download.stop.signal.aborted) return new Promise<never>(() => undefined);
          throw error;
        })
      : download.done;
  /** What `download` brings, or the one left going beside it, whichever comes first. */
  const either = (url: string, download: Download): Promise<unknown> => {
    const other = slow.get(url);
    if (other === undefined || other === download) return brought(download);
    // The server no longer has the file: the other, silent maybe, is not waited for.
    const gone = new Promise<never>((_resolve, reject) => {
      for (const { done } of [other, download])
        done.catch((error: unknown) => {
          if (error instanceof Gone) reject(error);
        });
    });
    const first = Promise.any([
      brought(other).then(() => true),
      brought(download).then(() => false),
    ]).then((kept) => {
      // The one beside it came past the cache: the server answers now, so the file is asked for
      // once more, into the cache, where the import finds it. Every try that waited for it hears
      // it come: the first asks, and the others wait for what that one asked for.
      const asked = kept ? undefined : going.get(url);
      if (asked !== undefined) return brought(asked);
      for (const each of [slow, going]) {
        each.get(url)?.stop.abort();
        each.delete(url);
      }
      if (kept) return undefined;
      // A file come whole is more of it, and what that one asks for counts from its start.
      furthest.delete(url);
      heard();
      return brought(ask(url, 'reload'));
    });
    return Promise.race([gone, first]);
  };
  const ask = (url: string, cache?: RequestCache): Download => {
    const stop = new AbortController();
    const download: Download = {
      heard: clock(),
      stop,
      done: fetchImpl(url, { ...(cache === undefined ? {} : { cache }), signal: stop.signal })
        .then(async (response) => {
          download.heard = clock();
          if (noAnswer(response.status)) {
            await response.body?.cancel();
            throw new Error(`${url}: HTTP ${String(response.status)}`);
          }
          if (response.status === 404 || response.status === 410) throw new Gone(url);
          const reader = response.body?.getReader();
          const most = furthest.get(url) ?? [-1, -1];
          furthest.set(url, most);
          const kind = cache === 'no-store' ? 1 : 0;
          for (let size = 0; ;) {
            if (size > most[kind]) {
              most[kind] = size;
              heard();
            }
            const piece = await reader?.read();
            if (piece === undefined || piece.done) return;
            size += piece.value.length;
            download.heard = clock();
          }
        })
        .finally(() => {
          if (going.get(url) === download) going.delete(url);
          if (slow.get(url) === download) slow.delete(url);
        }),
    };
    going.set(url, download);
    return download;
  };
  return (url, attempt) => {
    const earlier = going.get(url);
    const coming = [earlier, slow.get(url)].find((each) => each && clock() - each.heard < quiet);
    if (coming !== undefined) return either(url, earlier ?? coming);
    if (patient && earlier !== undefined && !slow.has(url)) slow.set(url, earlier);
    else earlier?.stop.abort();
    const beside = slow.has(url);
    return either(url, ask(url, beside ? 'no-store' : attempt > 0 ? 'reload' : undefined));
  };
}

export interface LateCodeOptions {
  /** Stops the tries: the page has gone. */
  readonly signal?: AbortSignal;
  readonly times?: TryTimes;
  /**
   * Settles once each file has come; by default fetched until it has (lateFiles), a download
   * still coming joined rather than asked for again (downloads). `stop` ends its tries, as
   * `waited` does when a later one finds no open panel waiting on the module.
   */
  readonly fetchFiles?: (
    files: readonly string[],
    stop: AbortSignal,
    waited: () => boolean,
  ) => Promise<unknown>;
  /** Where Vite's helper adds the module's style sheets: the page's head. */
  readonly head?: HTMLElement;
  /**
   * Hears that the module is lost to the page: a later try failed with every style sheet in, so
   * its own request failed after its files had come, or the server no longer has one of its files,
   * while an open panel waits on it. By default
   * the page loads again, though not twice in a row (index.html snowlightLost).
   */
  readonly lost?: (error: unknown) => void;
  /**
   * From which try on (the first is 1) one for a file of it that fails outright has the module
   * lost: `lost` hears of it then, if an open panel waits on it. By default none does. An import
   * that fails with every file in has two tries, whatever this is.
   */
  readonly most?: number;
  /** Whether a slow answer to a first request still counts, the later ones beside it (downloads). */
  readonly patient?: boolean;
  /**
   * Hears each time more of the module has come: a piece of one of its files that no request
   * before brought (downloads), all of them (its style sheets are asked for then, for the first
   * time), or a style sheet, which is heard only once it is in.
   */
  readonly heard?: () => void;
  /**
   * Whether an open panel waits on the module: the tries go on only while one does, and the
   * next call starts them again. By default, always.
   */
  readonly wanted?: () => boolean;
}

/**
 * The function that loads the module `load` imports, whose chunks' files are
 * `files`: the same promise for every call, which brings the module once a try
 * has. While the module cannot be had, the tries go on, each wait doubling up
 * to a while (app/tries.ts TRY_TIMES), until it is in or `signal` stops them;
 * none is kept failed (a `fetchFiles` that rejects is asked again at the next
 * call). A later try that finds no open panel waiting on it (`wanted`) stops
 * them, so the page loads again for it only for a panel open now, never by
 * itself; the next call starts them again where they stopped.
 */
export function lateCode<T>(
  files: readonly string[],
  load: () => Promise<T>,
  options: LateCodeOptions = {},
): () => Promise<T> {
  const { patient = false, most = Infinity, heard = () => undefined } = options;
  const get = downloads(undefined, undefined, undefined, patient, heard);
  const {
    signal,
    times,
    fetchFiles = (urls, stop, waited) =>
      lateFiles(urls, undefined, stop, (url, attempt) =>
        attempt > 0 && !waited()
          ? new Promise<never>(() => undefined)
          : get(url, attempt).catch((error: unknown) => {
              if ((error instanceof Gone || attempt + 1 >= most) && wanted()) lost(error);
              throw error;
            }),
      ),
    lost = (error) => {
      self.snowlightLost(error);
    },
    wanted = () => true,
  } = options;
  let held: Promise<T> | null = null;
  let sheets: Sheet[] = [];
  /** The tries of the import made so far, in every run. */
  let tried = 0;
  /** Whether every file has come. */
  let come = false;
  /** Starts the tries again where they stopped, with no open panel waiting; null while they go. */
  let idle: (() => void) | null = null;
  const attempt = async (count: number): Promise<T> => {
    if (count > 0) {
      // Each sheet not in yet is added again, beside any still loading, and waited for.
      for (const sheet of sheets) sheet.again(count);
      await Promise.all(sheets.map((sheet) => sheet.ready()));
      // Every sheet is in, and Vite's helper adds none again: a failure now is the module's own,
      // which the browser may keep failed. The page loads again for it, only while a panel waits
      // on it.
      return load().catch((error: unknown) => {
        if (wanted()) lost(error);
        throw error;
      });
    }
    // The sheets the build's import adds to the head, as it is called.
    const head = options.head ?? document.head;
    const before = new Set(head.children);
    heard();
    const loading = load();
    sheets = [...head.children]
      .filter(
        (element): element is HTMLLinkElement =>
          !before.has(element) &&
          element instanceof HTMLLinkElement &&
          element.rel === 'stylesheet',
      )
      .map((link) => watchSheet(link, patient, heard));
    return loading;
  };
  /**
   * Fetches the files, then imports the module, each tried until it comes (`win`); `lose` hears
   * fetchFiles fail. Stops once a later try finds no open panel waiting on it, or `signal` goes.
   */
  const run = (win: (module: T) => void, lose: (error: unknown) => void): void => {
    const stop = new AbortController();
    const end = (): void => {
      stop.abort();
    };
    signal?.addEventListener('abort', end);
    /** Whether the tries go on: an open panel waits on the module; if none does, they stop. */
    const waited = (): boolean => {
      if (stop.signal.aborted) return false;
      if (wanted()) return true;
      end();
      signal?.removeEventListener('abort', end);
      idle = () => {
        idle = null;
        run(win, lose);
      };
      return false;
    };
    (come ? Promise.resolve() : fetchFiles(files, stop.signal, waited)).then(() => {
      if (stop.signal.aborted) return;
      come = true;
      // Started again with no panel waiting by now: no try (the first could not stop the tries).
      if (tried > 0 && !waited()) return;
      const attempts = tries((nth) => {
        const count = tried++;
        if (count > 0 && !waited()) return new Promise<never>(() => undefined);
        return attempt(count).catch((error: unknown) => {
          if (nth + 1 >= most && wanted()) lost(error);
          throw error;
        });
      }, times);
      stop.signal.addEventListener('abort', attempts.stop);
      void attempts.won.then(win);
    }, lose);
  };
  return () => {
    if (held === null) {
      const made = new Promise<T>((resolve, reject) => {
        run(resolve, reject);
      });
      held = made;
      // Kept only while it can still bring the module: a next call starts again.
      made.catch(() => {
        if (held === made) held = null;
      });
    }
    idle?.();
    return held;
  };
}

/** A module the page holds something back for, but not for as long as it is open (codeInTime). */
export interface CodeInTime<T> {
  /**
   * The module; null once nothing more of it has come for `ms` with the page awake, or it is lost,
   * or `end` ends it. There is no limit on the whole: one that keeps coming is waited for, however
   * slowly.
   */
  wait(): Promise<T | null>;
  /** The module, asked for with nothing held back for it: tried for once while no wait goes on. */
  warm(): Promise<T>;
  /** Ends every wait now. */
  end(): void;
}

/**
 * The module `load` imports, loaded as lateCode loads it, for what cannot wait on it for good:
 * a slow answer still counts (`patient`), and each wait ends in time, after `most` failures or
 * `ms` with nothing more of it (`heard`). The page then goes on without the module, and never
 * loads again for it; one that comes after that is there for the next wait.
 */
export function codeInTime<T>(
  files: readonly string[],
  load: () => Promise<T>,
  options: { readonly signal?: AbortSignal; readonly ms: number; readonly most: number },
): CodeInTime<T> {
  const { signal, ms, most } = options;
  /** Each wait going on: how it ends without the module, and how its time starts again. */
  const waits = new Set<{ readonly end: () => void; readonly heard: () => void }>();
  const end = (): void => {
    for (const each of [...waits]) each.end();
  };
  const code = lateCode(files, load, {
    ...(signal === undefined ? {} : { signal }),
    most,
    patient: true,
    wanted: () => waits.size > 0,
    lost: end,
    heard: () => {
      for (const each of waits) each.heard();
    },
  });
  return {
    wait: () =>
      new Promise((resolve) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const over = (module: T | null): void => {
          clearTimeout(timer);
          waits.delete(each);
          resolve(module);
        };
        const each = {
          end: () => {
            over(null);
          },
          heard: () => {
            clearTimeout(timer);
            const due = performance.now() + ms;
            timer = setTimeout(() => {
              // Long past its time: the page slept (a locked phone, a closed lid), and this runs
              // before what came meanwhile is heard. The time starts again.
              if (performance.now() - due > TRY_TIMES.deadline) each.heard();
              else each.end();
            }, ms);
          },
        };
        each.heard();
        waits.add(each);
        code().then(over, each.end);
      }),
    warm: code,
    end,
  };
}

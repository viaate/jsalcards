/**
 * What a link to one school or one district asks for first: run from the
 * page's head (tools/opener.ts), beside the app's first script, for an
 * address that names one, or the bare address with a school pinned; and from
 * a school's or a district's own page, which carries it with the script that
 * brings the map in (pages/takeover.ts).
 *
 * Without it such a visit learns what it needs a step at a time: the first
 * script, then the app's code, then the panel's, then the school's files, and
 * the map's megabyte beside them all the while. Here everything the panel's
 * answer needs is asked for at once, from the id alone: the panel's code, the
 * school's (or district's) own small file (data/open-format.ts), the closings
 * and its part of the chances. The map's code is asked for once all that is on
 * its way, and the rest of the page's waits (app/opening.ts).
 *
 * It only asks. What each answer says is read by the code that reads it on any
 * other visit, which takes the answer from here (Opening.take) and treats it as
 * its own request's: a file that did not come, or is not what it should be, is
 * read as it always was. So nothing here decides what a visitor is told.
 */

import DISTRICT_CODE from 'virtual:snowlight/files/open-district';
import MAP_CODE from 'virtual:snowlight/files/open-map';
import SCHOOL_CODE from 'virtual:snowlight/files/open-school';
import OPEN_VERSION from 'virtual:snowlight/open-files';

import { districtBucket, openFolder, partOf, partPath, schoolBucket } from '../data/open-address';
import type { Aim, Opening } from './opening';

/** How long an answer asked for here may stand for a read made later, in milliseconds. */
const STANDS_MS = 15_000;
/** How long the map waits for the answer once the panel's code has come: never for good. */
const ANSWER_WAIT_MS = 3000;
/** And in all, for a page whose code does not come. */
const ANSWER_LIMIT_MS = 12_000;
/** How long everything else waits for the near map after the answer and the map's code. */
const NEAR_LIMIT_MS = 12_000;
/**
 * And how long after the answer for that code: on a very slow line it takes longer than the near
 * map's own wait, and what would come beside it would keep it back for minutes.
 */
const CODE_LIMIT_MS = 30_000;

/** Where the live files are, and where a visit notes that it reads them elsewhere (data/live-roots.ts). */
const LIVE_ROOT = import.meta.env.VITE_SNOWLIGHT_LIVE_ROOT;
const LIVE_NOTES = ['snowlight-live-root', 'snowlight-live-root-off'];
/** Where OpenFreeMap says what today's street tiles are (near-tiles.ts). */
const TILE_JSON = 'https://tiles.openfreemap.org/planet';

/**
 * A school's or a district's own page, by its address (state/page-path.ts PAGE_PATH, which this
 * file cannot import: it shares no code with any other, tools/opener.ts).
 */
const PAGE_PATH = /^\/(school|district)s\/[a-z]{2}\/[^/]+-(\d{12}|\d{7}|[0-9A-Z]{8})\/?$/u;

/** The address's query, a page's own school or district first, as a link by id has it. */
export function searchOf(at: { readonly pathname: string; readonly search: string }): string {
  const [, kind, id] = PAGE_PATH.exec(at.pathname) ?? [];
  return kind === undefined || id === undefined
    ? at.search
    : `?${kind}=${id}${at.search.replace('?', '&')}`;
}

/** The school or district the address opens on (state/url.ts), or the pinned school. */
export function linkOf(
  address: string,
  pin: () => string | null,
  mode: () => string | null = () => null,
): { kind: 'school' | 'district'; id: string } | null {
  const params = new URLSearchParams(address);
  // A past day reads none of today's files; another mode opens no panel, one kept from the last
  // visit at a bare address too (index.html); the admin view is asked for by itself.
  const shows = params.get('mode') ?? (address.length < 2 ? mode() : null) ?? 'schools';
  if (params.has('replay') || params.has('admin') || shows !== 'schools') return null;
  const school = (params.get('school') ?? '').trim().toUpperCase();
  if (/^(?:\d{12}|[0-9A-Z]{8})$/u.test(school)) return { kind: 'school', id: school };
  const district = (params.get('district') ?? '').trim();
  if (/^\d{7}$/u.test(district)) return { kind: 'district', id: district };
  if (params.has('zip') || params.has('at')) return null;
  const pinned = pin();
  return pinned === null ? null : { kind: 'school', id: pinned };
}

/** The pinned school (state/pin.ts), or null. */
function pinned(): string | null {
  try {
    const kept = JSON.parse(localStorage.getItem('snowlight:pin') ?? 'null') as {
      v?: unknown;
      school?: unknown;
    } | null;
    const id = kept?.v === 1 ? kept.school : null;
    return typeof id === 'string' && /^(?:\d{12}|[0-9A-Z]{8})$/u.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** The mode the last visit left the page in (modes/registry.ts), or null. */
function keptMode(): string | null {
  try {
    return localStorage.getItem('snowlight:mode');
  } catch {
    return null;
  }
}

/** Whether this visit reads the live files from their first address, as far as it has noted. */
function readsFirstRoot(): boolean {
  try {
    return LIVE_NOTES.every((note) => sessionStorage.getItem(note) === null);
  } catch {
    return true;
  }
}

/** A promise and the function that settles it; settled by itself after `ms`. */
function gate(ms: number): { settled: Promise<void>; open: () => void } {
  let open = (): void => undefined;
  const settled = new Promise<void>((resolve) => {
    open = resolve;
  });
  setTimeout(open, ms);
  return { settled, open };
}

/**
 * Asks for what the link needs. `styles` are the style sheets of a school's panel, by address, and
 * `districtStyles` those a district's has besides.
 */
export function start(styles: readonly string[], districtStyles: readonly string[]): void {
  // The page has started without it (main.ts): nothing asked for here would be taken.
  if (document.querySelector('main.stage:not([data-static-shell])') !== null) return;
  const link = document.documentElement.hasAttribute('data-mode')
    ? null
    : linkOf(searchOf(location), pinned, keptMode);
  if (link === null) return;
  const { kind, id } = link;
  // By both clocks: one may stand still while the device sleeps (data/live.ts).
  const began = performance.now();
  const beganAt = Date.now();
  const stands = (): boolean => {
    const age = Date.now() - beganAt;
    return performance.now() - began <= STANDS_MS && age <= STANDS_MS && age >= -1000;
  };
  const asked = new Map<string, Promise<Response>>();
  // What nobody took is let go.
  setTimeout(() => {
    asked.clear();
  }, STANDS_MS);
  /**
   * Asks for a file of code or style, which the page's own import finds in the browser's cache:
   * settles with its headers, whatever becomes of it, and `then` hears once it is all here.
   */
  const fetchCode = (url: string, init: RequestInit = {}, then?: () => void): Promise<unknown> => {
    const answer = fetch(new URL(url, document.baseURI).href, init);
    void answer
      .then((response) => response.arrayBuffer())
      .catch(() => undefined)
      .then(then);
    return answer.catch(() => undefined);
  };
  /** Asks for a file the page's code reads: its answer is kept for `take`. */
  const ask = (url: string, init: RequestInit = {}): void => {
    // Read to its end at once, so the whole of it is here by the time it is wanted.
    const whole = fetch(url, init).then(async (response) => {
      const { status, statusText, headers } = response;
      const body = await response.arrayBuffer();
      return new Response(status === 204 || status === 304 ? null : body, {
        status,
        statusText,
        headers,
      });
    });
    whole.catch(() => undefined);
    asked.set(url, whole);
  };

  const answer = gate(ANSWER_LIMIT_MS);
  const mapCode = gate(ANSWER_LIMIT_MS + CODE_LIMIT_MS);
  const near = gate(ANSWER_LIMIT_MS + CODE_LIMIT_MS + NEAR_LIMIT_MS);
  const coded = gate(ANSWER_LIMIT_MS);
  let aimAt: Opening['aimAt'] = () => undefined;
  const aim = new Promise<Aim | null>((resolve) => {
    aimAt = resolve;
  });
  void answer.settled.then(() => {
    // The place not known by now: the map starts on the country, and goes there from it.
    aimAt(null);
    setTimeout(mapCode.open, CODE_LIMIT_MS);
    void mapCode.settled.then(() => {
      setTimeout(near.open, NEAR_LIMIT_MS);
    });
  });
  const live = (path: string): string | null =>
    LIVE_ROOT === undefined || LIVE_ROOT === ''
      ? null
      : new URL(path, LIVE_ROOT.replace(/\/*$/u, '/')).href;
  const part = live(partPath(partOf(id)));
  let file: string | null = null;
  const opened: Opening = {
    kind,
    id,
    get file() {
      return file;
    },
    part,
    take(url, init) {
      const found = asked.get(url);
      asked.delete(url);
      if (found === undefined || !stands()) return undefined;
      const signal = init?.signal;
      if (signal === null || signal === undefined) return found;
      return new Promise((resolve, reject) => {
        const giveUp = (): void => {
          reject(signal.reason as Error);
        };
        if (signal.aborted) giveUp();
        signal.addEventListener('abort', giveUp, { once: true });
        found.then(resolve, reject);
      });
    },
    answered: answer.settled,
    answer: answer.open,
    near: near.settled,
    arrive() {
      answer.open();
      near.open();
    },
    aim,
    aimAt,
    async place(page) {
      if (page.state.view !== null) return null;
      const at = await aim;
      return at !== null && page.state.selection?.id === id ? at() : null;
    },
    left(page) {
      if (page.state.selection?.id === id) return false;
      opened.arrive();
      return true;
    },
    coded: coded.settled,
  };
  window.snowlightOpen = opened;

  // The answer: its own file, today's, its part of the chances, and the code that shows it.
  if (OPEN_VERSION !== '' && 'DecompressionStream' in window) {
    const name =
      kind === 'school' ? `s${String(schoolBucket(id))}` : `d${String(districtBucket(id))}`;
    const base = `${import.meta.env.BASE_URL}data/${openFolder(OPEN_VERSION)}`;
    file = new URL(`${base}${name}.bin`, document.baseURI).href;
    ask(file);
  }
  if (readsFirstRoot()) {
    for (const url of [part, live('live/closings.json')]) {
      if (url !== null) ask(url, { cache: 'no-cache' });
    }
  }
  const own = kind === 'school' ? SCHOOL_CODE : [...districtStyles, ...DISTRICT_CODE];
  const code = [...styles, ...own].map((url) => fetchCode(url));
  // The map, once all of that is on its way: its code, and where today's street tiles are.
  void Promise.all(code).then(() => {
    let left = MAP_CODE.length;
    const came = (): void => {
      left -= 1;
      if (left <= 1) coded.open();
      if (left <= 0) mapCode.open();
    };
    if (left === 0) mapCode.open();
    for (const url of MAP_CODE) void fetchCode(url, { priority: 'low' }, came);
    ask(TILE_JSON, { priority: 'low' });
    setTimeout(answer.open, ANSWER_WAIT_MS);
  });
}

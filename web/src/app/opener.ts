/**
 * What a link to one school or one district asks for first: run from the
 * page's head (tools/opener.ts), beside the app's first script, for an
 * address that names one, or the bare address with a school pinned.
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
import type { MapView } from '../map/basemap/bounds';
import type { Opening } from './opening';

/** How long an answer asked for here may stand for a read made later, in milliseconds. */
const STANDS_MS = 15_000;
/** How long the map waits for the answer once the panel's code has come: never for good. */
const ANSWER_WAIT_MS = 3000;
/** And in all, for a page whose code does not come. */
const ANSWER_LIMIT_MS = 12_000;
/** How long everything else waits for the near map after the answer. */
const NEAR_LIMIT_MS = 12_000;

/** Where the live files are, and where a visit notes that it reads them elsewhere (data/live-roots.ts). */
const LIVE_ROOT = import.meta.env.VITE_SNOWLIGHT_LIVE_ROOT;
const LIVE_NOTES = ['snowlight-live-root', 'snowlight-live-root-off'];
/** Where OpenFreeMap says what today's street tiles are (near-tiles.ts). */
const TILE_JSON = 'https://tiles.openfreemap.org/planet';

/** The school or district the address opens on (state/url.ts), or the pinned school. */
export function linkOf(
  address: string,
  pin: () => string | null,
): { kind: 'school' | 'district'; id: string } | null {
  const params = new URLSearchParams(address);
  // A past day reads none of today's files; another mode opens no panel.
  if (params.has('replay') || (params.get('mode') ?? 'schools') !== 'schools') return null;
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

/** Asks for what the link needs. `styles` are the panel's style sheets, by address. */
export function start(styles: { readonly school: string[]; readonly district: string[] }): void {
  const link = document.documentElement.hasAttribute('data-mode')
    ? null
    : linkOf(location.search, pinned);
  if (link === null) return;
  const { kind, id } = link;
  const began = performance.now();
  const asked = new Map<string, Promise<Response>>();
  /** Asks for `url`; settles with its headers, whatever becomes of it. */
  const ask = (url: string, init: RequestInit = {}): Promise<unknown> => {
    const answer = fetch(url, init);
    // Read to its end at once, so the whole of it is here, and in the browser's cache, by the
    // time it is wanted.
    const whole = answer.then(async (response) => {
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
    return answer.catch(() => undefined);
  };

  const answer = gate(ANSWER_LIMIT_MS);
  const near = gate(ANSWER_LIMIT_MS + NEAR_LIMIT_MS);
  const coded = gate(ANSWER_LIMIT_MS);
  let aimAt: Opening['aimAt'] = () => undefined;
  const aim = new Promise<MapView | null>((resolve) => {
    aimAt = resolve;
  });
  void answer.settled.then(() => {
    // The place not known by now: the map starts on the country, and goes there from it.
    aimAt(null);
    setTimeout(near.open, NEAR_LIMIT_MS);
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
      if (found === undefined || performance.now() - began > STANDS_MS) return undefined;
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
    coded: coded.settled,
  };
  window.snowlightOpen = opened;

  // The answer: its own file, today's, its part of the chances, and the code that shows it.
  if (OPEN_VERSION !== '' && 'DecompressionStream' in window) {
    const name =
      kind === 'school' ? `s${String(schoolBucket(id))}` : `d${String(districtBucket(id))}`;
    const base = `${import.meta.env.BASE_URL}data/${openFolder(OPEN_VERSION)}`;
    file = new URL(`${base}${name}.bin`, document.baseURI).href;
    void ask(file);
  }
  if (readsFirstRoot()) {
    for (const url of [part, live('live/closings.json')]) {
      if (url !== null) void ask(url, { cache: 'no-cache' });
    }
  }
  const code = [...styles[kind], ...(kind === 'school' ? SCHOOL_CODE : DISTRICT_CODE)].map((url) =>
    ask(new URL(url, document.baseURI).href),
  );
  // The map, once all of that is on its way: its code, and where today's street tiles are.
  void Promise.all(code).then(() => {
    let left = MAP_CODE.length;
    const came = (): void => {
      left -= 1;
      if (left <= 1) coded.open();
    };
    for (const url of MAP_CODE) {
      const href = new URL(url, document.baseURI).href;
      void ask(href, { priority: 'low' });
      asked.get(href)?.then(came, came);
    }
    void ask(TILE_JSON, { priority: 'low' });
    setTimeout(answer.open, ANSWER_WAIT_MS);
  });
}

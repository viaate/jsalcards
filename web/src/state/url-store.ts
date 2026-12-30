/**
 * Keeps the address bar and the app in step.
 *
 * - Map moves go through `setView` and are written with history.replaceState
 *   once the map has been still for a moment, so panning never adds history.
 * - Opening a school, district or ZIP pushes one history entry, so Back
 *   returns to what was open before (or to nothing). Closing it replaces the
 *   current entry, so Forward never reopens something that was closed.
 * - Going somewhere new, as a search pick does, pushes one entry that holds
 *   both the selection (none for a city) and the view the map is going to,
 *   so Back returns to the place before, whatever was open there.
 * - Back and Forward re-read the address and tell subscribers, with the
 *   origin "history", so the map can move to the view that entry holds.
 *
 * A link can hold a selection and a view together: that is the school as the
 * sender saw it, so the app opens the school and keeps that view rather than
 * moving to the school. Parameters other modules add to the query are left as
 * they are.
 *
 * In the states where a school and a district have one address, their own page's
 * (one-address.ts, page-path.ts), it is what the bar shows while they are open and what a share
 * gives, with nothing added to it. An entry says the address by id until the
 * page's own is known (`named`: the panel names it, a moment after it opens),
 * then becomes it in place, a link sent by id among them. The view such an
 * entry is left with is kept in its history state (VIEW_STATE), so Back,
 * Forward and a reload find it as they do with ?at=. With nothing open, the
 * address is the front page's again. Everywhere else, and in a build with no
 * pages, the address stays the one by id, and a page's own address, which the
 * map is only at with no network (pwa/config.ts), becomes it.
 *
 * A map view no link can open, its center outside the bounds every view link
 * is held to (as over Hawaii in Flights), is recorded as no view: a link would
 * open at the nearest coast instead, so a reload or a shared copy opens the
 * country, or the place the address opens by its own name.
 */

import { wrapLongitude } from '../map/basemap/bounds';
import {
  EMPTY_STATE,
  mergeHref,
  formatView,
  normalizeView,
  pageSelection,
  parseUrlState,
  parseView,
  roundView,
  sameSelection,
  sameState,
  sameView,
  shareHref,
  stateQuery,
} from './url';
import type { Selection, UrlState, View } from './url';

/** Where a state change came from. */
export type StateOrigin =
  /** The address the page opened with, sent to each new subscriber. */
  | 'initial'
  /** Back or Forward. */
  | 'history'
  /** The address the page opened with, read after the app started without it (late-url-store.ts). */
  | 'address'
  /** A call to select or setView. */
  | 'app';

/** Where an entry whose address is a page keeps its map view, in its history state, as ?at= writes it. */
export const VIEW_STATE = 'snowlightAt';

/**
 * The states where a page is the one address (one-address.ts), as tools/school-pages.ts writes them
 * into the build: none in one with no pages, so under another path, behind the waitlist or without
 * a directory.
 */
declare const __ONE_ADDRESS__: string | undefined;
const ONE_ADDRESS = typeof __ONE_ADDRESS__ === 'string' ? __ONE_ADDRESS__ : '';

/** Said on the window as an open panel names its page, kept beside it (app/page-link.ts PANEL_PAGE). */
const PANEL_PAGE = 'snowlight:page';

export type UrlStateListener = (state: UrlState, origin: StateOrigin) => void;

/** The parts of `window` the store uses, so tests can hand it a fake. */
export interface UrlStoreHost extends EventTarget {
  readonly location: { readonly href: string };
  readonly history: Pick<History, 'state' | 'pushState' | 'replaceState'>;
  readonly document?: Pick<
    Document,
    'visibilityState' | 'addEventListener' | 'removeEventListener'
  >;
  setTimeout(handler: () => void, timeout: number): number;
  clearTimeout(id: number | undefined): void;
}

export interface UrlStoreOptions {
  /** Defaults to `window`. */
  host?: UrlStoreHost;
  /** How long the view must be still before it is written. Default 300 ms. */
  debounceMs?: number;
  /** The states where a page is the one address ("nc,tn", "all", ""). Defaults to this build's. */
  pages?: string;
}

export interface SelectOptions {
  /** Keep the current history entry instead of adding one. Default false. */
  replace?: boolean;
}

export interface ShareOptions {
  /** Whether the link keeps the map view. Defaults to true only when nothing is selected. */
  view?: boolean;
}

export interface UrlStore {
  /** The state the address bar holds, or is about to hold. */
  readonly state: UrlState;
  /**
   * Calls `listener` now with the current state (origin "initial") and after
   * every change. Returns the function that stops it. Also a Svelte store.
   */
  subscribe(listener: UrlStateListener): () => void;
  /**
   * Opens a school, district or ZIP, or closes it with null. Opening adds a
   * history entry, unless `replace` keeps the current one (what the app opens
   * with by itself, such as the pinned school, is not a step to go back from).
   */
  select(selection: Selection | null, options?: SelectOptions): void;
  /**
   * Goes somewhere new, as a search pick does: pushes one history entry that
   * holds `next.selection` (null for a place with nothing to open, such as a
   * city) and `next.view`, where the map is going. Back returns to the entry
   * before, with its own selection and view; Forward comes back here. Does
   * nothing when the address already holds both.
   */
  navigate(next: UrlState): void;
  /**
   * Records the map view, or none for a view no link can open where it is.
   * Written after `debounceMs` without another call.
   */
  setView(view: View | null): void;
  /** Writes a pending view now. */
  flush(): void;
  /** An absolute link to the current selection (and view, see ShareOptions). */
  shareUrl(options?: ShareOptions): string;
  /** Writes what is pending and stops listening to the page. */
  destroy(): void;
}

/** The store itself, which also hears of pages. */
export interface PagedUrlStore extends UrlStore {
  /**
   * The page of a school or a district ("/schools/nc/…/"), once it is known: where a page is the
   * one address, the address becomes it, in place, while what it is about is open, now and whenever
   * it is opened again.
   */
  named(path: string): void;
}

const DEFAULT_DEBOUNCE_MS = 300;
/** After the browser refuses a write: wait this long, this many times, then leave it to the next change. */
const RETRY_MS = 2_000;
const RETRIES = 3;

/** Degrees a center can sit off the bounds and still be one a link opens where it is. */
const LINKABLE_SLACK = 1e-9;

/** Whether a link opens `view` where it is: its center inside the bounds links are held to. */
function linkable(view: View): boolean {
  const normal = normalizeView(view);
  return (
    normal !== null &&
    Math.abs(normal.lat - view.lat) <= LINKABLE_SLACK &&
    Math.abs(normal.lon - wrapLongitude(view.lon)) <= LINKABLE_SLACK
  );
}

/** Throws on a malformed id: the app passes only ids it has looked up, so this is a bug. */
function checkSelection(selection: Selection | null): void {
  if (selection !== null) stateQuery({ selection, view: null });
}

export function createUrlStore(options: UrlStoreOptions = {}): PagedUrlStore {
  const host: UrlStoreHost = options.host ?? window;
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const pages = options.pages ?? ONE_ADDRESS;
  /** Whether the page at `path` is the one address of what it is about: by its state's folder. */
  const isAddress = (path: string): boolean =>
    pages === 'all' || pages.split(',').includes(path.split('/')[2] ?? '');
  /** The pages known so far, by what each is about. */
  const known = new Map<string, string>();
  const listeners = new Set<UrlStateListener>();

  let state: UrlState = EMPTY_STATE;
  let timer: number | undefined;
  let destroyed = false;
  let warned = false;

  const notify = (origin: StateOrigin): void => {
    for (const listener of [...listeners]) listener(state, origin);
  };

  const keyOf = (selection: Selection): string => `${selection.kind} ${selection.id}`;
  /** The page of what is open, or null: none open, none known, or none in this build. */
  const pageOf = ({ selection }: UrlState): string | null =>
    selection === null ? null : (known.get(keyOf(selection)) ?? null);

  /** An entry's history state with the view of `state` in it, where its address has no room for one. */
  const stateWith = (entry: unknown, page: string | null): unknown => {
    const kept = typeof entry === 'object' && entry !== null ? { ...entry } : {};
    const at = page === null || state.view === null ? null : formatView(state.view);
    if (at === ((kept as Record<string, unknown>)[VIEW_STATE] ?? null)) return entry;
    if (at !== null) return { ...kept, [VIEW_STATE]: at };
    const others = Object.entries(kept).filter(([key]) => key !== VIEW_STATE);
    return others.length === 0 ? null : Object.fromEntries(others);
  };
  const viewIn = (entry: unknown): View | null => {
    const at = (entry as Record<string, unknown> | null)?.[VIEW_STATE];
    return typeof at === 'string' ? parseView(at) : null;
  };

  /** Writes `state` to the current entry, or to a new one. False if the browser refused. */
  const write = (mode: 'push' | 'replace'): boolean => {
    const page = pageOf(state);
    const target = mergeHref(host.location.href, state, page);
    const entry: unknown = mode === 'push' ? null : host.history.state;
    const next = stateWith(entry, page);
    if (mode === 'replace' && target === host.location.href && next === entry) return true;
    try {
      if (mode === 'push') host.history.pushState(next, '', target);
      else host.history.replaceState(next, '', target);
      return true;
    } catch (error) {
      // Safari throws once a page rewrites its URL too often; the next write catches up.
      if (!warned) console.warn('Snowlight: could not update the address', error);
      warned = true;
      return false;
    }
  };

  const cancel = (): void => {
    if (timer !== undefined) host.clearTimeout(timer);
    timer = undefined;
  };

  const flush = (): void => {
    if (timer === undefined) return;
    cancel();
    write('replace');
  };

  const schedule = (delay = debounceMs, retries = RETRIES): void => {
    cancel();
    timer = host.setTimeout(() => {
      timer = undefined;
      if (!write('replace') && retries > 0) schedule(RETRY_MS, retries - 1);
    }, delay);
  };

  /** Reads the address and drops what does not parse from it. */
  const load = (): void => {
    const url = new URL(host.location.href);
    state = parseUrlState(url.search);
    const own = pageSelection(url.pathname);
    if (own !== null) {
      // The page's address says what is open, whatever its query says besides.
      if (isAddress(url.pathname) && !known.has(keyOf(own))) known.set(keyOf(own), url.pathname);
      state = { selection: own, view: state.view ?? viewIn(host.history.state) };
    }
    write('replace');
  };

  const onPopState = (): void => {
    // A pending view belongs to the entry just left; writing it here would overwrite this one.
    cancel();
    const before = state;
    load();
    // Hash-only navigations fire popstate too; they change nothing here.
    if (!sameState(before, state)) notify('history');
  };
  const onHidden = (): void => {
    if (host.document?.visibilityState !== 'visible') flush();
  };

  const named = (path: string): void => {
    const about = destroyed || !isAddress(path) ? null : pageSelection(path);
    if (about === null || known.get(keyOf(about)) === path) return;
    known.set(keyOf(about), path);
    if (sameSelection(about, state.selection) && !write('replace')) schedule(RETRY_MS);
  };
  const onPanel = (): void => {
    const { snowlightPanel } = host as { snowlightPanel?: string };
    if (snowlightPanel !== undefined) named(snowlightPanel);
  };

  load();
  // One named before this code was in (late-url-store.ts), then each as it is.
  onPanel();
  host.addEventListener(PANEL_PAGE, onPanel);
  host.addEventListener('popstate', onPopState);
  host.addEventListener('pagehide', flush);
  host.document?.addEventListener('visibilitychange', onHidden);

  return {
    get state() {
      return state;
    },

    subscribe(listener) {
      listeners.add(listener);
      listener(state, 'initial');
      return () => {
        listeners.delete(listener);
      };
    },

    select(selection, selectOptions = {}) {
      checkSelection(selection);
      if (destroyed || sameSelection(state.selection, selection)) return;
      // Leave the current entry with its latest view before moving on.
      flush();
      state = { ...state, selection };
      write(selection === null || selectOptions.replace === true ? 'replace' : 'push');
      notify('app');
    },

    navigate(next) {
      checkSelection(next.selection);
      if (destroyed) return;
      const target: UrlState = {
        selection: next.selection,
        view: next.view === null ? null : roundView(next.view),
      };
      if (sameState(state, target)) return;
      // Leave the current entry with its latest view before moving on.
      flush();
      state = target;
      write('push');
      notify('app');
    },

    setView(view) {
      if (destroyed) return;
      const rounded = view === null || !linkable(view) ? null : roundView(view);
      if (sameView(state.view, rounded)) return;
      state = { ...state, view: rounded };
      schedule();
      notify('app');
    },

    named,

    flush,

    shareUrl(shareOptions = {}) {
      const withView = shareOptions.view ?? state.selection === null;
      return shareHref(
        host.location.href,
        { selection: state.selection, view: withView ? state.view : null },
        pageOf(state),
      );
    },

    destroy() {
      if (destroyed) return;
      flush();
      destroyed = true;
      listeners.clear();
      host.removeEventListener('popstate', onPopState);
      host.removeEventListener(PANEL_PAGE, onPanel);
      host.removeEventListener('pagehide', flush);
      host.document?.removeEventListener('visibilitychange', onHidden);
    },
  };
}

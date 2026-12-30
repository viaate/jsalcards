/**
 * The names the page goes by, for the browser's tab, for search engines and for the address bar:
 * its one canonical address (<link rel="canonical">), its title and its description.
 *
 * A school and a district have a page of their own (src/pages/slug.ts), and the map opens on it in
 * place (src/pages/takeover.ts): while a panel is open, the canonical address is its page's, and so
 * is the address bar's (state/url-store.ts `named`, which hears it from here: PANEL_PAGE). A link
 * by id (?school=, ?district=) names no canonical address until its panel has named its page, so it
 * never says it is the front page, unless there is no such school or district here: what it shows is
 * the front page then. Anything else on the map, a view of it (?at=) and a ZIP code's
 * (?zip=) too, names the front page. The privacy policy, the terms and How Snowlight guesses
 * (?privacy, ?terms, ?how) are pages of the front page's own, and each names itself; opened over a
 * school's or a district's own page, at an address that is served as that page, they are a part of
 * it, and the page goes on naming itself.
 *
 * index.html serves all of the map's own addresses with the same HTML, which names none as served.
 * Its script adds the front page's (data-front) where the address is one of the front page's; this
 * module then keeps the one it finds, or adds the one there is. A school's or a district's page is
 * served with its own, which this keeps up as panels open and close. Started with the app's
 * services (app/boot.ts), beside app/legal.ts, so the page's first script carries none of it. Any
 * other page served with a canonical address of its own (the waitlist) keeps it, and this adds
 * nothing.
 */
import type { LegalPageName } from '../copy-legal';
import { SITE } from '../pages/slug';
import { pagePlace } from '../state/page-path';

/** A school's or a district's page the map has taken over (pages/takeover.ts), as it was served. */
export interface ServedPage {
  /** "/schools/ks/…/". */
  readonly path: string;
  readonly title: string;
  readonly description: string;
  /** The front page's own title and description, for when its panel closes. */
  readonly front: { readonly title: string; readonly description: string };
  /** What the page says of the place, for its panel to hold (ui/PanelShell.svelte). */
  readonly text: HTMLElement;
  /** The same with what its lists say is posted, for while no live file can be read (page-day.ts). */
  readonly asServed: HTMLElement;
  /**
   * What it says of its own day: its latest status and its chance, each with its time, or null
   * where it has none. Absent until the map's page has taken its place.
   */
  day?: { readonly status: HTMLElement | null; readonly chance: HTMLElement | null };
  /** The map in words (index.html's #words), out of the page while it is a school's: frontWords. */
  readonly words: HTMLElement;
  /** Set once the map cannot come (a file of it was lost): the page is as it was served, for good. */
  stays?: true;
}

declare global {
  interface Window {
    /** Set where the page served was a school's or a district's own; absent on the front page. */
    snowlightPage?: ServedPage;
    /** The page the last panel to name one named, for the address store (PANEL_PAGE). */
    snowlightPanel?: string;
  }
}

/**
 * Sent to the window as a panel names its page (state/url-store.ts, which spells it itself: its
 * code is loaded on its own, again after a failed download, and shares nothing with the panels').
 */
export const PANEL_PAGE = 'snowlight:page';

let link: HTMLLinkElement | null = null;
/** The full-screen page over the map, which comes before any panel under it. */
let legal: LegalPageName | null = null;
/** The open panels' own pages, the last opened last: one, or two for a moment as one follows another. */
let panels: readonly { readonly path: string }[] = [];
/** A school or a district is open or opening, whether or not a panel has named its page. */
let placed = false;

/** The canonical path of what the page shows, or null while that is not known. */
function canonicalPath(): string | null {
  if (legal !== null && pagePlace(location.pathname) === null) return `/?${legal}`;
  const panel = panels.at(-1);
  if (panel !== undefined) return panel.path;
  if (atServed()) return location.pathname;
  return placed ? null : '/';
}

/**
 * Whether the address is still that of the school's or district's page served here. It is then that
 * page, whatever is open: the address store's code may be late, or never come, and until it is in
 * the map knows of nothing open (state/late-url-store.ts).
 */
function atServed(): boolean {
  return window.snowlightPage?.path === location.pathname;
}

/** Whether the page stays the text it was served as, whatever of the map still runs. */
function stays(): boolean {
  return window.snowlightPage?.stays === true;
}

function write(): void {
  if (link === null || stays()) return;
  const path = canonicalPath();
  if (path === null) {
    link.remove();
    return;
  }
  link.href = `${SITE}${path}`;
  if (!link.isConnected) document.head.append(link);
}

/** Adds the page's canonical address and keeps it. Returns the function that takes it out. */
export function startPageLink(): () => void {
  const served = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (served !== null && served.dataset.front === undefined && window.snowlightPage === undefined)
    return () => undefined;
  const own = served ?? document.createElement('link');
  own.rel = 'canonical';
  link = own;
  write();
  return () => {
    own.remove();
    if (link === own) link = null;
  };
}

/**
 * The map in words (index.html's #words), which says how the whole country is: in the page, or kept
 * out of a school's or a district's own page, which is about that place alone, until its panel
 * closes and the page is the front page's.
 */
export function frontWords(): HTMLElement | null {
  return document.getElementById('words') ?? window.snowlightPage?.words ?? null;
}

/** Puts the words where they belong now: before the page's own links, or out of a place's own page. */
export function putWords(words: HTMLElement): void {
  if ((placed || atServed() || stays()) && window.snowlightPage?.words === words) {
    words.remove();
    return;
  }
  const links = document.getElementById('links');
  document.body.insertBefore(words, links?.parentNode === document.body ? links : null);
}

/** Whether a school or a district there is is open, its panel's page known yet or not. */
export function placeShown(open: boolean): void {
  placed = open;
  const words = window.snowlightPage?.words;
  if (!open && words?.isConnected === false) putWords(words);
  write();
}

/** Names the full-screen page shown (app/legal.ts), or none with null. */
export function legalPageShown(page: LegalPageName | null): void {
  legal = page;
  write();
}

/** Names an open panel's own page ("/schools/ks/…/"). Returns the function for when it closes. */
export function panelPageShown(path: string): () => void {
  const panel = { path };
  panels = [...panels, panel];
  write();
  window.snowlightPanel = path;
  dispatchEvent(new Event(PANEL_PAGE));
  // Once more: a link by id has become the page's own address now, and what is shown full-screen over
  // it a part of that page.
  write();
  return () => {
    panels = panels.filter((open) => open !== panel);
    write();
  };
}

/** The page served, where it is the page at `path`. */
export function servedPage(path: string | undefined): ServedPage | null {
  const served = window.snowlightPage;
  return served !== undefined && served.path === path ? served : null;
}

/**
 * Puts an open panel's words in the tab's title and the page's description, as its own page has
 * them: the very ones it was served with, where this is that page. Returns the function that puts
 * the front page's back, or whatever was there before the panel.
 */
export function nameTab(path: string | undefined, title: string, description: string): () => void {
  if (stays()) return () => undefined;
  const meta = document.querySelector('meta[name="description"]');
  const before = window.snowlightPage?.front ?? {
    title: document.title,
    description: meta?.getAttribute('content') ?? null,
  };
  const words = servedPage(path) ?? { title, description };
  document.title = words.title;
  meta?.setAttribute('content', words.description);
  return () => {
    document.title = before.title;
    if (before.description !== null) meta?.setAttribute('content', before.description);
  };
}

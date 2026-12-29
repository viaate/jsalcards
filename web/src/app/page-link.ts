/**
 * The names the page goes by, for the browser's tab, for search engines and for the address bar:
 * its one canonical address (<link rel="canonical">), its title and its description.
 *
 * A school and a district have a page of their own (src/pages/slug.ts), and the map opens on it in
 * place (src/pages/takeover.ts): while a panel is open, the canonical address is its page's, and so
 * is the address bar's (state/url-store.ts `named`, which hears it from here: onPanelPage). A link
 * by id (?school=, ?district=) names no canonical address until its panel has named its page, so it
 * never says it is the front page. Anything else on the map names the front page. The privacy
 * policy, the terms and How Snowlight guesses (?privacy, ?terms, ?how) are pages of the front
 * page's own, and each names itself.
 *
 * index.html serves all of the map's own addresses with the same HTML. It names the front page
 * (data-front), and takes that out again at once where the address has a query, since a school's
 * link is not the front page; this module then keeps the one it finds, or adds the one there is. A
 * school's or a district's page is served with its own, which this keeps up as panels open and
 * close. Started with the app's services (app/boot.ts), beside app/legal.ts, so the page's first
 * script carries none of it. Any other page served with a canonical address of its own (the
 * waitlist) keeps it, and this adds nothing.
 */
import type { LegalPageName } from '../copy-legal';
import { SITE } from '../pages/slug';

/** A school's or a district's page the map has taken over (pages/takeover.ts), as it was served. */
export interface ServedPage {
  /** "/schools/ks/…/". */
  readonly path: string;
  readonly title: string;
  readonly description: string;
  /** The front page's own title and description, for when its panel closes. */
  readonly front: { readonly title: string; readonly description: string };
  /** What the page says, for its panel to hold (ui/PanelShell.svelte). */
  readonly text: HTMLElement;
  /** Has the page's text say what the live files say now, if it can (pages/live.ts). */
  readonly refresh: () => void;
}

declare global {
  interface Window {
    /** Set where the page served was a school's or a district's own; absent on the front page. */
    snowlightPage?: ServedPage;
  }
}

let link: HTMLLinkElement | null = null;
/** The full-screen page over the map, which comes before any panel under it. */
let legal: LegalPageName | null = null;
/** The open panels' own pages, the last opened last: one, or two for a moment as one follows another. */
let panels: readonly { readonly path: string }[] = [];
/** A school or a district is open or opening, whether or not a panel has named its page. */
let placed = false;
const listeners = new Set<(path: string) => void>();

/** The canonical path of what the page shows, or null while that is not known. */
function canonicalPath(): string | null {
  if (legal !== null) return `/?${legal}`;
  const panel = panels.at(-1);
  if (panel !== undefined) return panel.path;
  if (!placed) return '/';
  const served = window.snowlightPage;
  return served?.path === location.pathname ? served.path : null;
}

function write(): void {
  if (link === null) return;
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

/** Whether a school or a district is open, its panel's page known yet or not. */
export function placeShown(open: boolean): void {
  placed = open;
  write();
}

/** Names the full-screen page shown (app/legal.ts), or none with null. */
export function legalPageShown(page: LegalPageName | null): void {
  legal = page;
  write();
}

/** Calls `listener` with each page a panel names, the one open now first. Returns what stops it. */
export function onPanelPage(listener: (path: string) => void): () => void {
  listeners.add(listener);
  const open = panels.at(-1);
  if (open !== undefined) listener(open.path);
  return () => {
    listeners.delete(listener);
  };
}

/** Names an open panel's own page ("/schools/ks/…/"). Returns the function for when it closes. */
export function panelPageShown(path: string): () => void {
  const panel = { path };
  panels = [...panels, panel];
  write();
  for (const listener of [...listeners]) listener(path);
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

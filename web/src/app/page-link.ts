/**
 * The page's one canonical address (<link rel="canonical">), which tells a search engine what the
 * address it is on is another way to. The map opens on many: a school's link (?school=), a
 * district's (?district=), a view of the map (?at=). A school and a district have a page of their
 * own (src/pages/slug.ts), so an open panel names that page; anything else on the map names the
 * front page. The privacy policy, the terms and How Snowlight guesses (?privacy, ?terms, ?how) are
 * pages of the front page's own, and each names itself.
 *
 * index.html serves every one of these addresses with the same HTML. It names the front page
 * (data-front), and takes that out again at once where the address has a query, since a school's
 * link is not the front page; this module then keeps the one it finds, or adds the one there is.
 * Started with the app's services (app/boot.ts), beside app/legal.ts, so the page's first script
 * carries none of it. A page served with a canonical address of its own (the waitlist) keeps it,
 * and this adds nothing.
 */
import type { LegalPageName } from '../copy-legal';
import { SITE } from '../pages/slug';

let link: HTMLLinkElement | null = null;
/** The full-screen page over the map, which comes before any panel under it. */
let legal: LegalPageName | null = null;
/** The open panels' own pages, the last opened last: one, or two for a moment as one follows another. */
let panels: readonly { readonly path: string }[] = [];

function write(): void {
  if (link === null) return;
  link.href = `${SITE}${legal === null ? (panels.at(-1)?.path ?? '/') : `/?${legal}`}`;
}

/** Adds the page's canonical address and keeps it. Returns the function that takes it out. */
export function startPageLink(): () => void {
  const served = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (served !== null && served.dataset.front === undefined) return () => undefined;
  const added = served ?? document.createElement('link');
  added.rel = 'canonical';
  link = added;
  write();
  document.head.append(added);
  return () => {
    added.remove();
    if (link === added) link = null;
  };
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
  return () => {
    panels = panels.filter((open) => open !== panel);
    write();
  };
}

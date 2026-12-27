/**
 * The address /?near: "Show my area" as a link, which the site's pages of closings carry
 * (pages/render.ts). It does what a tap on that button does (App.svelte locate): the browser asks
 * the person where they are, and the map glides to their area. Where they say no, the phone does
 * not know, or they are off the map, the country stays and the search field takes the focus, with
 * a hint to type a town; the same where nobody has answered after a while, and an answer that
 * comes later still counts.
 *
 * The place goes to the map and nowhere else: no address, no request, nothing kept.
 * Loaded for that address alone (boot.ts), so no other visit downloads it.
 */
import { copy } from '../copy';
import { nearCopy } from '../copy-pages';
import type { Place } from '../map/basemap/limits';

/** How long nobody answers before the search field is offered, in milliseconds. */
export const NEAR_WAIT_MS = 8000;

export interface NearLinkOptions {
  /** The locate button's own ask: `done` gets the place, or null for none. */
  readonly locate: (done: (place: Place | null) => void) => void;
  /** Shows the place's area; false where it is off the map, or there is no map. */
  readonly showNear: (place: Place) => Promise<boolean>;
  /** Whether a school, a district or a ZIP code is open: the person is on to something else. */
  readonly opened: () => boolean;
  readonly signal: AbortSignal;
}

/** The query without `near`, every other part as it is written. */
export function withoutNear(search: string): string {
  const kept = search
    .slice(1)
    .split('&')
    .filter((part) => part !== '' && !/^near(?:=|$)/u.test(part));
  return kept.length === 0 ? '' : `?${kept.join('&')}`;
}

/** Asks, and shows the area or offers the search field. */
export function startNear({ locate, showNear, opened, signal }: NearLinkOptions): void {
  // Asked once: a reload, or a link copied from the address bar, is the map as it stands.
  history.replaceState(
    history.state,
    '',
    `${location.pathname}${withoutNear(location.search)}${location.hash}`,
  );
  const field = document.querySelector<HTMLInputElement>('.search-input');
  const elsewhere = (): boolean => signal.aborted || opened() || (field?.value ?? '') !== '';
  const offerSearch = (): void => {
    if (field === null || elsewhere()) return;
    field.placeholder = nearCopy.typeTown;
    field.focus({ preventScroll: true });
  };
  const waited = setTimeout(offerSearch, NEAR_WAIT_MS);
  signal.addEventListener('abort', () => {
    clearTimeout(waited);
  });
  locate((place) => {
    clearTimeout(waited);
    void (async () => {
      if (elsewhere()) return;
      if (place === null || !(await showNear(place))) {
        offerSearch();
        return;
      }
      if (field === null) return;
      field.placeholder = copy.search.placeholder;
      field.blur();
    })();
  });
}

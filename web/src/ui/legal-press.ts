/**
 * A press on a link to a page app/legal.ts shows: at the foot of Settings and of the menu's About
 * page (LegalLinks.svelte), and the menu's own row to How Snowlight guesses (MenuPanel.svelte).
 */

/** The pages these links open. */
export type LegalLink = 'privacy' | 'terms' | 'how';

/**
 * A link pressed: `onopen` runs, and the page opens in place, over the app. A press with a
 * modifier key, or with any button but the main one, is left to the browser, as on any link: a
 * new tab or window at the link's own address.
 */
export function openLegalPage(event: MouseEvent, page: LegalLink, onopen: () => void): void {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  onopen();
  window.dispatchEvent(new CustomEvent('snowlight:legal', { detail: page }));
}

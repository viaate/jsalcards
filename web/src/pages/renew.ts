/**
 * The page's own newer copy, where the live map does not open over it (no WebGL 2, or a file of the
 * map lost: takeover.ts), a script of its own (renew-entry.ts). The live files give a
 * school's page its status and its chance (live.ts) and nothing else; a district's page, and what
 * the lists of either say is posted, are worked out only when the site is built. It is built every
 * few minutes, so a page older than that is read again from its own address and what it says is put
 * in place of what it said, part by part. It is also what keeps a page up on a network that blocks
 * the live files: its own address is one the visitor has reached.
 *
 * Only the text is taken, never a script of the newer page, and only of the same page: by its own
 * canonical address. Where nothing newer comes, the page stays as it is: each line on it is dated.
 */
import { PREDICTIONS_FRESH_MS } from '../data/school-day.ts';
import { REFRESH_MS } from './live.ts';

/** The page's text. While the map's page is put together behind it that one has a <main> too. */
const MAIN = 'body>main';
/** A school's page says when it was built (render.ts "Page built"); a district's does not. */
const BUILT = 'body>[data-nosnippet]';

/** The instant an element's first time is for, or null without one. */
function timeIn(element: Element | null): number | null {
  const at = Date.parse(element?.querySelector('time')?.getAttribute('datetime') ?? '');
  return Number.isNaN(at) ? null : at;
}

/** When a page was built: as it says itself, or as the site's server says of its file. */
export function builtAt(doc: Document, modified: string | null): number | null {
  const at = timeIn(doc.querySelector(BUILT)) ?? Date.parse(modified ?? '');
  return Number.isNaN(at) ? null : at;
}

/**
 * The page's lines on its own day and all the rest: the day's stand up to the third heading, as the
 * takeover reads them (takeover.ts lasting).
 */
function parts(main: Element): readonly [day: Element[], rest: Element[]] {
  const lines = [...main.children];
  const third = lines.filter((line) => line.tagName === 'H2')[2];
  const cut = third === undefined ? lines.length : lines.indexOf(third);
  return [lines.slice(0, cut), lines.slice(cut)];
}

/** Puts the lines `next` where `last` stood, those alike left as they are. */
function put(main: Element, last: readonly Element[], next: readonly Element[]): void {
  if (last.length === next.length) {
    last.forEach((line, i) => {
      const other = next[i];
      if (other !== undefined && other.outerHTML !== line.outerHTML) line.replaceWith(other);
    });
    return;
  }
  const after = last.at(-1)?.nextElementSibling ?? null;
  for (const line of last) line.remove();
  for (const line of next) main.insertBefore(line, after);
}

/**
 * Puts what `next`, the page as the site has it now, built at `is`, says in the page's own text.
 * Nothing where it is another page. A school's lines on its day stay where the live refresh wrote
 * them from a newer file than that build had.
 */
export function renew(doc: Document, next: Document, is: number): boolean {
  const main = doc.querySelector(MAIN);
  const other = next.querySelector(MAIN);
  if (main === null || other === null) return false;
  const named = (page: Document): string | null =>
    page.querySelector('link[rel=canonical]')?.getAttribute('href') ?? null;
  if (named(doc) === null || named(doc) !== named(next)) return false;
  // Who reads on with the keyboard stays on the same link.
  const focused = doc.activeElement?.closest('main a')?.getAttribute('href') ?? null;
  const [day, rest] = parts(main);
  const [newDay, newRest] = parts(other);
  const said = day.map(timeIn).find((at) => at !== null) ?? null;
  // A build with nothing to say of the day had no live file fresh enough to say it from.
  const saysNow = newDay.map(timeIn).find((at) => at !== null) ?? is - PREDICTIONS_FRESH_MS;
  if (said === null || said <= saysNow) put(main, day, newDay);
  put(main, rest, newRest);
  const [line, newLine] = [doc.querySelector(BUILT), next.querySelector(BUILT)];
  if (line !== null && newLine !== null) line.replaceChildren(...newLine.childNodes);
  if (focused !== null && doc.activeElement === doc.body) {
    [...main.querySelectorAll('a')]
      .find((link) => link.getAttribute('href') === focused)
      ?.focus({ preventScroll: true });
  }
  return true;
}

/** Reads the page again when it is shown, and while it is, each time it is REFRESH_MS old. */
export function startRenew(doc: Document = document, fetcher: typeof fetch = fetch): void {
  let at = builtAt(doc, doc.lastModified) ?? Date.now();
  let last = -Infinity;
  let busy = false;
  const tick = (): void => {
    if (busy || doc.visibilityState === 'hidden' || doc.querySelector(MAIN) === null) return;
    const now = Date.now();
    if (now - Math.max(last, at) < REFRESH_MS - 1000) return;
    busy = true;
    last = now;
    void fetcher(doc.location.pathname, { cache: 'no-cache' })
      .then(async (response) => {
        if (!response.ok) return;
        const next = new DOMParser().parseFromString(await response.text(), 'text/html');
        const is = builtAt(next, response.headers.get('last-modified'));
        if (is !== null && is > at && renew(doc, next, is)) at = is;
      })
      .catch(() => undefined)
      .finally(() => {
        busy = false;
      });
  };
  tick();
  setInterval(tick, REFRESH_MS);
  doc.addEventListener('visibilitychange', tick);
}

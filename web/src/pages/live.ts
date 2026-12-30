/**
 * The school page's live refresh (docs/school-pages.md). tools/school-pages.ts bundles it on its
 * own (pages/<hash>.js, from live-entry.ts), so the map's scripts are untouched, and a page
 * built with a live root names it. For a visitor with JavaScript on, the page's status and chance
 * lines, each with its Updated time, are worked out again with the build's own rules (lines.ts)
 * from the live files the map reads (live/closings.json and predictions/latest.json, from the live
 * root, else its second root when the first cannot be reached), at the visitor's time: when the
 * page is shown and then every 5 minutes while it is. Until both files are read, and while either
 * is for another directory than the page's, the page stays as it was built: each line on it is
 * dated. A part whose file is the one the page was built from, still fresh and with the same lines
 * (another chance is said once a closing for its day is taken down), stays as built too, but for
 * the day after which a copy of the page is old: the page says it once, and either part can move it
 * (render.ts oldOnce). One from a newer file says its lines and time, and the sentence under a
 * chance (which school it is for), but not the chance's plain reason: that needs the panel's whole
 * why and the standing file, which stay on the live map.
 */

import { pagesCopy, pagesFormat } from '../copy-pages.ts';
import { parseClosings } from '../data/closings.ts';
import { parsePredictions, sameStamp } from '../data/school-day.ts';
import type { DirectoryStamp } from '../types/generated/index.ts';
import { chanceBlock, liveContext, statusBlock } from './lines.ts';
import type { Block } from './lines.ts';
import { ANSWER_LINE, KIND_LINE, answerOf, isoOf, oldOnce } from './render.ts';

/** How often a shown page reads the live files again. */
export const REFRESH_MS = 5 * 60_000;

/** What the build gives the script: the live roots, first one first, and the page's directory. */
export interface LiveSettings {
  readonly roots: readonly string[];
  readonly stamp: DirectoryStamp;
}

/** The live files a refresh read, each as its JSON. */
export interface LiveFiles {
  readonly closings: unknown;
  readonly predictions: unknown;
}

/** A fact the page's About the school gives, its lines joined into one; null where it has none. */
function factOf(main: Element, label: string): string | null {
  for (const term of main.querySelectorAll('dt')) {
    if (term.textContent !== label) continue;
    const lines = [...(term.nextElementSibling?.childNodes ?? [])].map((line) => line.textContent);
    return lines.filter((line) => line !== null && line !== '').join(', ');
  }
  return null;
}

/** The sentence under a chance, as the build writes it (render.ts schoolPage), from the page. */
function chanceFor(main: Element): string {
  return pagesFormat.forecastFor(
    main.querySelector('h1')?.textContent ?? '',
    factOf(main, pagesCopy.grades),
    factOf(main, pagesCopy.address),
  );
}

/**
 * What a page has under `heading`: the elements after it, up to the next heading or, under the
 * last of the dated parts, the link to the live map. No line of a dated part has a link.
 */
function under(heading: Element): Element[] {
  const found: Element[] = [];
  let next = heading.nextElementSibling;
  while (next !== null && next.tagName !== 'H2' && next.querySelector('a') === null) {
    found.push(next);
    next = next.nextElementSibling;
  }
  return found;
}

/**
 * Puts `block` under the heading `heading`, as render.ts blockSection writes it (its lines,
 * then "Updated" and its time, with the day after which a copy is old where it says it, then
 * `after` under a chance; or the words pointing to the live map alone), made as elements whose text
 * comes from the copy modules. The heading stays; of a part built from the same file whose lines are
 * `block`'s still, only what follows its time is written again.
 */
function replace(
  main: Element,
  heading: string,
  block: Block | null,
  missing: string,
  after: string | null = null,
): void {
  const title = [...main.querySelectorAll('h2')].find((h2) => h2.textContent === heading);
  if (title === undefined) return;
  const old = under(title);
  const built = old.map((element) => element.querySelector('time')).find((time) => time !== null);
  const until = pagesFormat.thenOld(block?.until);
  if (
    block !== null &&
    built?.getAttribute('datetime') === isoOf(block.at) &&
    old[0]?.textContent === block.lines.join('')
  ) {
    built.nextSibling?.remove();
    built.after(until);
    return;
  }
  const doc = title.ownerDocument;
  const parts: Element[] = [];
  if (block === null) {
    const words = doc.createElement('p');
    words.textContent = missing;
    parts.push(words);
  } else {
    const list = doc.createElement('ul');
    for (const line of block.lines) {
      const item = doc.createElement('li');
      item.textContent = line;
      list.append(item);
    }
    const time = doc.createElement('time');
    time.setAttribute('datetime', isoOf(block.at));
    time.textContent = pagesFormat.moment(block.at, block.timeZone);
    const at = doc.createElement('p');
    at.className = 'at';
    at.append(pagesFormat.updatedLead(), ' ', time, until);
    parts.push(list, at);
    if (after !== null && block.waits !== true) {
      const sentence = doc.createElement('p');
      sentence.className = 'for';
      sentence.textContent = after;
      parts.push(sentence);
    }
  }
  for (const element of old) element.remove();
  title.after(...parts);
}

/** The page's first sentence, for `status`: written again, or gone where it can say nothing. */
function answer(main: Element, status: Block | null): void {
  const name = main.querySelector('h1')?.textContent ?? '';
  const text = answerOf(name, status);
  let line = main.querySelector(ANSWER_LINE);
  if (text === null) {
    line?.remove();
    return;
  }
  if (line === null) {
    line = main.ownerDocument.createElement('p');
    main.querySelector(KIND_LINE)?.after(line);
  }
  if (line.textContent !== text) line.textContent = text;
}

/**
 * The page's status and chance worked out again from `files` at `now`. Nothing changes unless
 * both files are for the page's directory (the school's time zone and its decided days come from
 * them). A line that cannot be said now (a file more than 90 minutes old) gives way to the words
 * pointing to the live map, as at the build; one that holds no school day ahead, to when the next
 * chance shows.
 */
export function refresh(
  doc: Document,
  files: LiveFiles,
  now: Date,
  stamp: DirectoryStamp,
): boolean {
  const main = doc.querySelector('main[data-live]');
  if (!(main instanceof HTMLElement)) return false;
  // Where the school and its district are in the directory (render.ts schoolPage).
  const place = /^(\d+),(-?\d+)$/u.exec(main.dataset.live ?? '');
  if (place === null) return false;
  const [school, district] = [Number(place[1]), Number(place[2])];
  const closings = parseClosings(files.closings);
  const predictions = parsePredictions(files.predictions);
  if (closings === null || predictions === null) return false;
  if (!sameStamp(closings.directory, stamp) || !sameStamp(predictions.directory, stamp)) {
    return false;
  }
  const context = liveContext({ closings, predictions, builtAt: now }, stamp);
  const { status, chance } = oldOnce({
    status: statusBlock(context, school, district),
    chance: chanceBlock(context, school, district),
  });
  answer(main, status);
  replace(main, pagesCopy.latestStatus, status, pagesCopy.statusMissing);
  replace(main, pagesCopy.chance, chance, pagesCopy.chanceMissing, chanceFor(main));
  return true;
}

/** A live file's JSON from the first root that answers; null when none gives it. */
export async function readLive(
  roots: readonly string[],
  file: string,
  fetcher: typeof fetch,
): Promise<unknown> {
  for (const root of roots) {
    let response: Response;
    try {
      response = await fetcher(`${root}${file}`, { cache: 'no-cache' });
    } catch {
      continue; // not reached (a network that blocks the live host): the next root
    }
    if (!response.ok) return null;
    try {
      return (await response.json()) as unknown;
    } catch {
      return null;
    }
  }
  return null;
}

/** Reads the live files when the page is shown and every REFRESH_MS while it is (not hidden). */
export function start(
  settings: LiveSettings,
  doc: Document = document,
  fetcher: typeof fetch = fetch,
): void {
  if (settings.roots.length === 0 || doc.querySelector('main[data-live]') === null) return;
  let last = -Infinity;
  let busy = false;
  const tick = (): void => {
    if (busy || doc.visibilityState === 'hidden' || Date.now() - last < REFRESH_MS - 1000) return;
    busy = true;
    last = Date.now();
    void Promise.all([
      readLive(settings.roots, 'live/closings.json', fetcher),
      readLive(settings.roots, 'predictions/latest.json', fetcher),
    ])
      .then(([closings, predictions]) => {
        refresh(doc, { closings, predictions }, new Date(), settings.stamp);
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

/**
 * The school page's live refresh (docs/school-pages.md). tools/school-pages.ts bundles it on its
 * own (pages/live.<hash>.js, from live-entry.ts), so the map's scripts are untouched, and a page
 * built with a live root names it. For a visitor with JavaScript on, the page's status and chance
 * lines, each with its Updated time, are worked out again with the build's own rules (lines.ts)
 * from the live files the map reads (live/closings.json and predictions/latest.json, from the live
 * root, else its second root when the first cannot be reached), at the visitor's time: when the
 * page is shown and then every 5 minutes while it is. Until both files are read, and while either
 * is for another directory than the page's, the page stays as it was built: each line on it is
 * dated. A section whose file is the one the page was built from, and still fresh, stays as built
 * too; one from a newer file says its lines and time, and the sentence under a chance (which
 * school it is for), but not the chance's plain reason: that needs the panel's whole why and the
 * standing file, which stay on the live map.
 */

import { pagesCopy, pagesFormat } from '../copy-pages.ts';
import { parseClosings } from '../data/closings.ts';
import { parsePredictions, sameStamp } from '../data/school-day.ts';
import type { DirectoryStamp } from '../types/generated/index.ts';
import { chanceBlock, liveContext, statusBlock } from './lines.ts';
import type { Block } from './lines.ts';
import { answerOf, isoOf } from './render.ts';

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
 * Puts `block` in the section headed `heading`, as render.ts blockSection writes it (its lines,
 * then "Updated" and its time, then `after`; or the words pointing to the live map alone), made
 * as elements whose text comes from the copy modules. The heading stays; a section built from the
 * same file, which `block` still is, is left as is.
 */
function replace(
  main: Element,
  heading: string,
  block: Block | null,
  missing: string,
  after: string | null = null,
): void {
  for (const section of main.querySelectorAll('section')) {
    if (section.querySelector('h2')?.textContent !== heading) continue;
    const built = section.querySelector('time')?.getAttribute('datetime') ?? null;
    if (block !== null && built === isoOf(block.at)) return;
    const doc = section.ownerDocument;
    for (const child of [...section.children]) {
      if (child.tagName !== 'H2') child.remove();
    }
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
      at.append(pagesFormat.updatedLead(), ' ', time);
      parts.push(list, at);
      if (after !== null) {
        const sentence = doc.createElement('p');
        sentence.className = 'for';
        sentence.textContent = after;
        parts.push(sentence);
      }
    }
    section.append(...parts);
    return;
  }
}

/** The page's first sentence, for `status`: written again, or gone where it can say nothing. */
function answer(main: Element, status: Block | null): void {
  const name = main.querySelector('h1')?.textContent ?? '';
  const text = answerOf(name, status);
  let line = main.querySelector('p.answer');
  if (text === null) {
    line?.remove();
    return;
  }
  if (line === null) {
    line = main.ownerDocument.createElement('p');
    line.className = 'answer';
    main.querySelector('p.kind')?.after(line);
  }
  if (line.textContent !== text) line.textContent = text;
}

/**
 * The page's status and chance worked out again from `files` at `now`. Nothing changes unless
 * both files are for the page's directory (the school's time zone and its decided days come from
 * them). A line that cannot be said now (a file more than 90 minutes old, a day under way) gives
 * way to the words pointing to the live map, as at the build.
 */
export function refresh(
  doc: Document,
  files: LiveFiles,
  now: Date,
  stamp: DirectoryStamp,
): boolean {
  const main = doc.querySelector('main[data-school]');
  if (!(main instanceof HTMLElement)) return false;
  const school = Number(main.dataset.school);
  const district = Number(main.dataset.district);
  if (!Number.isInteger(school) || !Number.isInteger(district)) return false;
  const closings = parseClosings(files.closings);
  const predictions = parsePredictions(files.predictions);
  if (closings === null || predictions === null) return false;
  if (!sameStamp(closings.directory, stamp) || !sameStamp(predictions.directory, stamp)) {
    return false;
  }
  const context = liveContext({ closings, predictions, builtAt: now }, stamp);
  const status = statusBlock(context, school, district);
  const chance = chanceBlock(context, school, district);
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
  if (settings.roots.length === 0 || doc.querySelector('main[data-school]') === null) return;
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

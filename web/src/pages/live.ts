/**
 * The school page's live refresh (docs/school-pages.md). tools/school-pages.ts bundles it on its
 * own (pages/live.<hash>.js, from live-entry.ts), so the map's scripts are untouched, and a page
 * built with a live root names it. For a visitor with JavaScript on, the page's status and chance
 * lines, each with its Updated time, are worked out again with the build's own rules (lines.ts)
 * from the live files the map reads (live/closings.json and predictions/latest.json, from the live
 * root, else its second root when the first cannot be reached), at the visitor's time: when the
 * page is shown and then every 5 minutes while it is. Until both files are read, and while either
 * is for another directory than the page's, the page stays as it was built: each line on it is
 * dated. A section with the same news keeps every element and only its time is new; one with other
 * news says its lines and time, and the sentence under a forecast (what it is for). Neither says the
 * chance's plain reason under a newer time: the warning it names may be over, and to tell needs the
 * panel's whole why and the standing file, which stay on the live map. No height is kept free for words that may come (style.ts).
 */

import { pagesCopy } from '../copy-pages.ts';
import { parseClosings } from '../data/closings.ts';
import { parsePredictions, sameStamp } from '../data/school-day.ts';
import type { DirectoryStamp } from '../types/generated/index.ts';
import { chanceBlock, liveContext, statusBlock } from './lines.ts';
import { answerPart, statusSecond } from './render.ts';
import type { Answer, Part } from './render.ts';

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

/**
 * What a section says and the shape each line has (its class: a later day's differs), but for a
 * chance's reason and when it was updated, to tell the same news from other.
 */
function saysOf(section: Element): string {
  return [...section.querySelectorAll('div > :not(.w), section > p')]
    .filter((line) => line.querySelector('time') === null)
    .map((line) => `${line.className} ${line.textContent}`)
    .join('\n');
}

/** An answer's element (render.ts Part) made in the page, its text from the copy modules. */
function made(doc: Document, { tag, letter, at, parts }: Part): Element {
  const element = doc.createElement(tag);
  if (letter !== undefined) element.className = letter;
  if (at !== undefined) element.setAttribute('datetime', at);
  element.append(...parts.map((part) => (typeof part === 'string' ? part : made(doc, part))));
  return element;
}

/**
 * Puts an answer in its section, in the build's own markup (render.ts answerPart). A section that
 * says the same as before keeps every element, and only its time is written anew; a newer time takes
 * away the reason, which the older file gave. One with other news is replaced whole: a new
 * element takes the old one's place, as the sheet orders the sections by their class, and one
 * moved by its class would count as a jump of the page.
 */
function replace(section: Element, answer: Answer, second = false): void {
  const next = made(section.ownerDocument, answerPart(answer, second));
  const [time, newer] = [section.querySelector('time'), next.querySelector('time')];
  if (saysOf(next) !== saysOf(section) || (time === null) !== (newer === null)) {
    section.replaceWith(next);
    return;
  }
  if (time !== null && newer !== null && time.dateTime !== newer.dateTime) {
    time.dateTime = newer.dateTime;
    time.textContent = newer.textContent;
    section.querySelector('.w')?.remove();
  }
  if (next.className !== section.className) {
    const same = section.cloneNode(true) as Element;
    if (second) same.className = next.className;
    else same.removeAttribute('class');
    section.replaceWith(same);
  }
}

/** What the build said a page's forecast is for, kept while a refresh has no forecast to say it of. */
const sentences = new WeakMap<Document, string>();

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
  // "10,4": the school's position and its district's (-1 for none).
  const [school = NaN, district = NaN] = (main.dataset.school ?? '').split(',').map(Number);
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
  const sections = [...main.querySelectorAll('section')];
  const [statusSection, chanceSection] = [pagesCopy.latestStatus, pagesCopy.chance].map((title) =>
    sections.find((section) => section.querySelector('h2')?.textContent === title),
  );
  if (statusSection === undefined || chanceSection === undefined) return false;
  // The sentences the build wrote that hold with newer news too: the school year's count (the
  // status's one plain line with no time), and what a forecast is for, only beside a forecast (a
  // page built with none gains it at the next build).
  const season = [...statusSection.querySelectorAll('div > p:not([class])')].find(
    (line) => line.querySelector('time') === null,
  );
  const sentence = chanceSection.querySelector('section > p')?.textContent ?? sentences.get(doc);
  if (sentence !== undefined) sentences.set(doc, sentence);
  replace(
    statusSection,
    {
      title: pagesCopy.latestStatus,
      block: status,
      missing: pagesCopy.statusMissing,
      season: season?.textContent ?? null,
    },
    statusSecond(status, chance),
  );
  replace(chanceSection, {
    title: pagesCopy.chance,
    block: chance,
    missing: pagesCopy.chanceMissing,
    sentence: chance?.forecast === undefined ? null : (sentence ?? null),
  });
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

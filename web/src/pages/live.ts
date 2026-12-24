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
 * too; one from a newer file says its lines and time, and the sentence under a forecast (what it
 * is for), but not the chance's plain reason: that needs the panel's whole why and the
 * standing file, which stay on the live map.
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

/** What a section says and as of when, but for a chance's reason, to tell the same news from other. */
function saysOf(section: Element): string {
  const lines = [...section.querySelectorAll('div > :not(.w), section > p')];
  const at = section.querySelector('time')?.getAttribute('datetime') ?? '';
  return [...lines.map((line) => line.textContent), at].join('\n');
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
 * Puts an answer in its section, in the build's own markup (render.ts answerPart). A new
 * element takes the old one's place, as the sheet orders the sections by their class: one moved
 * by its class would count as a jump of the page. A section that says the same from the same file
 * keeps every word, with the reason the build gave it.
 */
function replace(section: Element, answer: Answer, second = false): void {
  const next = made(section.ownerDocument, answerPart(answer, second));
  if (saysOf(next) !== saysOf(section)) section.replaceWith(next);
  else if (next.className !== section.className) {
    const same = section.cloneNode(true) as Element;
    if (second) same.className = next.className;
    else same.removeAttribute('class');
    section.replaceWith(same);
  }
}

/** The box of the answer that leads the card: the chance's where the status comes second. */
function leadOf(main: Element): HTMLElement | null {
  return main.querySelector('.s + section > div') ?? main.querySelector('section > div');
}

function heightOf(element: Element | null): number {
  return element?.getBoundingClientRect().height ?? 0;
}

/**
 * Keeps an element at least `height` high where its new words take less; the sheet centers a held
 * answer's words, so what is left over is no one hole (style.ts).
 */
function hold(element: HTMLElement | null, height: number): void {
  if (element !== null && heightOf(element) < height)
    element.style.minHeight = `${String(height)}px`;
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
  const sentence = chanceSection.querySelector('section > p');
  // The button stays under a reader's thumb: the answer over it and the card keep the height they
  // had where the new words take less. What is below the card moves only where the answer under the
  // button grows, as when a school closes and gives a chance for the day after.
  const card = main.querySelector<HTMLElement>('div');
  const [lead, tall] = [heightOf(leadOf(main)), heightOf(card)];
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
    sentence: chance?.forecast === undefined ? null : (sentence?.textContent ?? null),
  });
  hold(leadOf(main), lead);
  hold(card, tall);
  return true;
}

/** Lets go of the held heights (hold), which were the other layout's. */
export function release(doc: Document): void {
  for (const element of doc.querySelectorAll('main [style]')) element.removeAttribute('style');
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
  // A phone turned on its side can go from the sheet to the card (style.ts).
  doc.defaultView?.matchMedia('(min-width:45em)').addEventListener('change', () => {
    release(doc);
  });
}

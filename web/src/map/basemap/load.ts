/**
 * Loads everything the WebGL basemap needs, all at once, after first paint.
 *
 * The downloads start together, a few a task, so none waits on another
 * (MapLibre's page module runs only once its shared module has, each in a
 * task of its own):
 *
 * - the basemap code (index.ts; its styles are in index.html),
 * - MapLibre's page module (maplibre.ts),
 * - MapLibre's shared module (maplibre-shared.ts), which the page module
 *   imports and MapLibre's workers import too, so it downloads once,
 * - the worker's source (maplibre-worker.ts), a few KB,
 * - the street tiles code (street-tiles.ts), which the workers import to cut
 *   street tiles to the US, so it downloads once too,
 * - the school tiles code (school-tiles.ts), which the workers import to read
 *   the school directory's tiles, likewise,
 * - the bundled continental US lines' city and state names, which the page
 *   reads to set the national view's names,
 * - the bundled lines themselves, which the page does not read: MapLibre's
 *   worker reads them from the browser's cache once the map asks for them,
 *   so it does not wait on the network then.
 *
 * The US mask archive itself is fetched whole, by the page, once someone is
 * on their way to streets near a border or a coast (index.ts prepareStreets),
 * and sent to the workers on a channel of this page's own (mask/feed.ts):
 * streets wholly inside the US need none (us-inside.ts). The school tiles,
 * when this build ships them, are read by the workers a range at a time from
 * zoom 9.
 *
 * Each of them is asked for again a few times, after a longer wait each time,
 * when it does not come (askAgain), so one lost request never costs a visit
 * its map.
 *
 * This module is small and ships in the entry chunk; the map code does not.
 */
import MAPLIBRE_URL from 'virtual:snowlight/maplibre-url';

import type { Basemap, BasemapOptions } from './index';
import { yieldToMain } from './steps';
import type { UsLinesData } from './style';
import { US_LINES_FILE, US_NAMES_FILE, US_STATES_FILE } from './us-geo';

export interface BasemapFactory {
  /** Creates the map: everything it needs is already here. */
  create(options: BasemapOptions): Promise<Basemap>;
}

/** URL of a file in public/, resolved against the site base so it works under a GitHub Pages path. */
export function publicUrl(path: string): string {
  return new URL(`${import.meta.env.BASE_URL}${path}`, document.baseURI).href;
}

/**
 * Tells the page's head that a part of the site did not come, as Vite does for a failed import
 * and nothing does for a fetched file (index.html): another mode's mark comes off, so Schools
 * shows whole meanwhile.
 */
export function tellLost(): void {
  dispatchEvent(new Event('vite:preloadError'));
}

/**
 * What `ask` brings, asked again up to `left` times while it fails: after a second, then two, and
 * so on, the head told each time (tellLost). A browser that keeps a module whose request failed
 * failed for as long as the page is open fails each later try at once, asking for nothing
 * (src/app/map-lost.ts).
 */
export async function askAgain<T>(ask: () => Promise<T>, left = 5): Promise<T> {
  for (let wait = 1_000; left > 0; left -= 1, wait *= 2) {
    try {
      return await ask();
    } catch {
      tellLost();
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return ask();
}

/** Fetches and parses the bundled lines' city and state names. */
export async function fetchUsNames(): Promise<UsLinesData> {
  const url = publicUrl(US_NAMES_FILE);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${String(response.status)}`);
  const data: unknown = await response.json();
  if (!isUsLines(data)) throw new Error(`${url}: not a GeoJSON FeatureCollection`);
  return data;
}

/**
 * Downloads the bundled lines without reading them: MapLibre's worker reads
 * them, from the browser's cache, once the map asks for them.
 */
export async function fetchUsLines(): Promise<void> {
  const url = publicUrl(US_LINES_FILE);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${String(response.status)}`);
  await response.arrayBuffer();
}

/** Has the browser fetch and compile a module now, without running it (a module preload). */
export function preloadModule(url: string): void {
  if (document.querySelector(`link[href="${url}"]`) !== null) return;
  const link = document.createElement('link');
  link.rel = 'modulepreload';
  link.href = url;
  document.head.append(link);
}

function isUsLines(data: unknown): data is UsLinesData {
  const lines = data as Partial<Record<'type' | 'features', unknown>> | null;
  return lines?.type === 'FeatureCollection' && Array.isArray(lines.features);
}

/**
 * Starts every download the map needs and resolves once all have arrived, the
 * modules have run and MapLibre's workers are starting. Rejects if any
 * download fails every time it is asked for (askAgain); the still then stays.
 * For a link whose place is on its way (`aim`), the bundled lines, drawn only
 * further out, are left for later: the map asks for them once it shows
 * (index.ts), or they come now where the place turns out not to be known, and
 * the map opens on the country.
 */
export async function loadBasemap(aim?: Promise<unknown>): Promise<BasemapFactory> {
  // MapLibre's two modules download together but run one after the other, each in a task of
  // its own: imported together, they arrive together and run in one long task. The page module
  // is preloaded (fetched and compiled, not run) and imported once the shared one has run.
  preloadModule(MAPLIBRE_URL);
  const sharedModule = askAgain(() => import('./maplibre-shared'));
  sharedModule.catch(() => undefined);
  // The rest are asked for in the tasks after, a few at a time: asking for a download is work
  // of its own on the page's main thread, some twenty of them at once a long task.
  await yieldToMain();
  const code = Promise.all([
    askAgain(() => import('./index')),
    askAgain(() => import('./maplibre-worker')),
  ]);
  code.catch(() => undefined);
  await yieldToMain();
  const rest = Promise.all([
    askAgain(() => import('./street-tiles')),
    askAgain(() => import('./school-tiles')),
    askAgain(fetchUsNames),
    aim === undefined
      ? askAgain(fetchUsLines)
      : aim.then((known) => (known === null ? askAgain(fetchUsLines) : undefined)),
  ]);
  // Held until they are awaited below: a download that fails at once is not left unhandled.
  rest.catch(() => undefined);
  const shared = await sharedModule;
  await yieldToMain();
  const maplibre = await askAgain(() => import('./maplibre'));
  await yieldToMain();
  const [[basemap, worker], [streetTiles, schoolTiles, usNames]] = await Promise.all([code, rest]);
  const workerUrl = basemap.startWorkers(
    maplibre,
    worker.workerUrl,
    shared,
    streetTiles,
    schoolTiles,
  );
  await yieldToMain();
  const schools = basemap.schoolTilesArchive();
  return {
    create: (options) =>
      basemap.createBasemap({
        ...options,
        maplibre,
        workerUrl,
        usNames,
        // MapLibre's workers read the lines and the names themselves: the page never hands
        // them over, a property at a time, on its main thread.
        fetchLines: fetchUsLines,
        usLinesUrls: { lines: publicUrl(US_LINES_FILE), names: publicUrl(US_NAMES_FILE) },
        schools,
        stateAreas: publicUrl(US_STATES_FILE),
      }),
  };
}

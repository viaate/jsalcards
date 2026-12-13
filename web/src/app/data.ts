/**
 * The app's data, wired up: which files this build ships, the school
 * directory (loaded the first time something needs it), the live glow, and
 * where a school, district or ZIP code is.
 *
 * The data code loads only when this build ships the files it reads, so a
 * build without data downloads none of it and requests nothing under data/.
 * Its files are fetched before it is imported, again after a failed download
 * (late-code.ts), as each panel's are: the school panel's code imports the
 * same chunks, which one lost request here would otherwise keep out too.
 */

import { DATA_FILES } from 'virtual:snowlight/data-files';
import CLOSINGS_FILES from 'virtual:snowlight/files/closings';
import DIRECTORY_FILES from 'virtual:snowlight/files/directory';
import LIVE_FILES from 'virtual:snowlight/files/live';
import PWA_DATA_FILES from 'virtual:snowlight/files/pwa-data';

import type { LitSchools, StatusCounts } from '../data/closings';
import type { LaterRows, MapDays } from '../data/live';
import type { DirectorySource } from '../data/directory';
import { DATA_PATHS, createDataFiles, dataRootFor, withLiveRoot } from '../data/files';
import type { DataFiles } from '../data/files';
import type { MapView } from '../map/basemap/bounds';
import type { DustSource, Glow } from '../map/glow-mount';
import { SHOW_ALL, sameFilter } from '../state/filter';
import type { MapFilter } from '../state/filter';
import type { Selection } from '../state/url';
import { PUBLISHED_PATHS } from '../types/generated';
import type { UtcInstant } from '../types/generated';
import { lateCode } from './late-code';
import type { SearchController } from './search';
import { ZOOM, viewForHit, zipHit } from './startup';

/** The data code the map's glow and the directory read with, each loaded when first needed. */
const directoryCode = lateCode(DIRECTORY_FILES, () => import('../data/directory'));
const pwaDataCode = lateCode(PWA_DATA_FILES, () => import('../pwa/data'));
const liveCode = lateCode(LIVE_FILES, () => import('../data/live'));
const closingsCode = lateCode(CLOSINGS_FILES, () => import('../data/closings'));

/** Where the map goes for a selection: a view, or a box to fit. */
export type Target =
  | {
      readonly view: MapView;
      /**
       * A place the app opens on by itself (a link's school, the pinned one):
       * the map opens straight there, with no flight on the way (Basemap openAt).
       */
      readonly open?: true;
    }
  | { readonly bounds: readonly [number, number, number, number]; readonly maxZoom: number };

export interface AppData {
  readonly files: DataFiles;
  /**
   * The school directory's source, or null when this build ships no directory. Its code is
   * tried for until it comes; the source reads the files again after a read that failed.
   */
  directories(): Promise<DirectorySource | null>;
}

/**
 * The data files this build ships, at this page's data root, and
 * live/closings.json at the live root the build names, when it names one
 * (VITE_SNOWLIGHT_LIVE_ROOT): the map, the school panel and the area panel
 * all read it through these files.
 */
export function createAppData(
  paths: readonly string[] = DATA_FILES,
  base: string = import.meta.env.BASE_URL,
): AppData {
  const shipped = createDataFiles(paths, dataRootFor(base, location.href));
  // Read where it is used, so the entry of a build without a live root (unset or empty) keeps
  // none of this: the build sets the variable as text, and drops the branch it cannot take.
  const liveRoot = import.meta.env.VITE_SNOWLIGHT_LIVE_ROOT;
  const files =
    liveRoot === undefined || liveRoot === ''
      ? shipped
      : withLiveRoot(shipped, liveRoot, import.meta.env.VITE_SNOWLIGHT_LIVE_LOOPBACK === '1');
  const shipsDirectory = files.has(PUBLISHED_PATHS.schoolDirectory) && files.has(DATA_PATHS.points);
  let source: Promise<DirectorySource | null> | null = null;
  return {
    files,
    directories() {
      if (!shipsDirectory) return Promise.resolve(null);
      source ??= Promise.all([directoryCode(), pwaDataCode()]).then(
        ([{ directorySource }, { evictStaticData }]) =>
          directorySource(files, { evict: (urls) => evictStaticData(urls) }),
      );
      return source;
    },
  };
}

/**
 * Where a selection is, from the directory (schools, districts) or the search
 * index (ZIP codes). Null when this build ships neither, or has no such place.
 */
export async function locate(
  data: AppData,
  selection: Selection,
  search: SearchController,
): Promise<Target | null> {
  if (selection.kind === 'zip') {
    const results = await search.lookup(selection.id);
    const hit = results === null ? null : zipHit(results.zips, selection.id);
    return hit === null ? null : { view: viewForHit(hit) };
  }
  const source = await data.directories();
  const directory = await source?.get();
  if (directory === undefined || directory === null) return null;
  const { districtBounds, schoolLocation } = await import('../data/directory');
  if (selection.kind === 'school') {
    const place = schoolLocation(directory, selection.id);
    return place === null ? null : { view: { ...place, zoom: ZOOM.school } };
  }
  const bounds = districtBounds(directory, selection.id);
  return bounds === null ? null : { bounds, maxZoom: ZOOM.districtMax };
}

/** What the live glow tells the page about the file it shows. */
export interface LiveGlowListeners {
  /** The generated_at of the file shown (null when none is), for the update time. */
  readonly onShown?: (generatedAt: UtcInstant | null) => void;
  /**
   * How many schools are lit in each status, of the kinds the menu's filter
   * shows (null while none is lit), for the legend and the menu.
   */
  readonly onCounts?: (counts: StatusCounts | null) => void;
  /** Which days the map shows, and where, for the key's day line (null while none is shown). */
  readonly onDays?: (days: MapDays | null) => void;
  /**
   * The closings for later days of the file shown, and the menu's filter, for
   * the map's later-day rings (map/later-rings.ts): null while none is shown,
   * and while a replay is on.
   */
  readonly onLater?: (later: LaterRows | null, filter: MapFilter) => void;
}

/** The live glow, running. */
export interface LiveGlow {
  /** Shows the lit schools this filter keeps, at once and without a pulse, and counts them. */
  filter(filter: MapFilter): void;
  /**
   * Holds the live glow while a replay is on (true): live files are still
   * read and kept, but nothing is painted, counted or timed until it is let
   * go (false), when the latest is painted once, without a pulse, and its
   * counts and time are given again whether or not they changed.
   */
  hold(held: boolean): void;
  stop(): void;
}

/**
 * The live glow of a build that ships no live file: nothing lit. Let go after
 * a replay, it clears the replay's lights, count and line.
 */
export function notLive(
  glow: Promise<Glow | null>,
  { onShown, onCounts, onDays }: LiveGlowListeners = {},
  held = false,
): LiveGlow {
  let holding = held;
  return {
    filter: () => undefined,
    hold(next) {
      const was = holding;
      holding = next;
      if (!was || next) return;
      void Promise.all([glow, import('../data/closings')]).then(([layer, { NOTHING_LIT }]) => {
        if (!holding) layer?.light(NOTHING_LIT);
      });
      onShown?.(null);
      onCounts?.(null);
      onDays?.(null);
    },
    stop: () => undefined,
  };
}

/**
 * The glow's dust, from the directory this build ships: where every school
 * is, its kind and who it is, for a tap on a speck. Null when it ships none.
 * Each read gives the copy the page reads now, the one a read against the
 * live file's stamp put in place of an older one (data/directory.ts), which
 * the dust follows each time schools light (map/glow-mount.ts).
 */
export function dustSource(data: AppData): DustSource {
  return async () => {
    const directory = await (await data.directories())?.get();
    if (directory === undefined || directory === null) return null;
    return {
      lngLat: directory.lngLat,
      kind: directory.kind,
      ids: directory.meta.ids,
      names: directory.meta.names,
    };
  };
}

/**
 * Lights today's affected schools on the glow, and keeps them current: a
 * build without live/closings.json never asks for it, and nothing glows.
 * The menu's filter (`filter`, and later changes to it) picks which of them
 * light; the counts are of the schools of the kinds it shows.
 */
export async function startLiveGlow(
  data: AppData,
  glow: Promise<Glow | null>,
  listeners: LiveGlowListeners = {},
  filter: MapFilter = SHOW_ALL,
  { held = false }: { readonly held?: boolean } = {},
): Promise<LiveGlow> {
  if (!data.files.has(PUBLISHED_PATHS.closings)) return notLive(glow, listeners, held);
  const { onShown, onCounts, onDays, onLater } = listeners;
  const [
    { closingsUrl, startLive },
    { onDataUpdate },
    { NOTHING_LIT, countShown, filterLit, sameCounts },
  ] = await Promise.all([liveCode(), pwaDataCode(), closingsCode()]);
  let shown = filter;
  /** The schools lit last, before the filter; null until the first. */
  let lit: LitSchools | null = null;
  let counted: StatusCounts | null = null;
  /** While a replay is on: live is read and kept, not shown. */
  let holding = held;
  /** The generated_at of the file shown last, given again when the hold ends. */
  let lastShown: UtcInstant | null = null;
  /** The days shown last, named again when the hold ends. */
  let lastDays: MapDays | null = null;
  /** Each paint's turn: a paint that lands after a newer one, or after a hold, is dropped. */
  let paints = 0;
  /** The later days of the file shown last, given again with a new filter and as a hold ends. */
  let lastLater: LaterRows | null = null;
  const count = (): void => {
    const next = lit === null ? null : countShown(lit, shown);
    if (holding || sameCounts(next, counted)) return;
    counted = next;
    onCounts?.(next);
  };
  const light = (next: LitSchools, pulse: boolean): void => {
    if (holding) return;
    const picked = filterLit(next, shown, pulse);
    const token = ++paints;
    void glow.then((layer) => {
      // Checked as it lands: a hold, or a newer paint, since it was asked for wins.
      if (holding || token !== paints) return;
      layer?.light(picked);
    });
  };
  const live = startLive({
    files: data.files,
    directory: async (stamp) => (await (await data.directories())?.get(stamp)) ?? null,
    onLight: (next) => {
      lit = next;
      light(next, true);
      count();
    },
    onShown: (generatedAt) => {
      lastShown = generatedAt;
      if (!holding) onShown?.(generatedAt);
    },
    onDays: (days) => {
      lastDays = days;
      if (!holding) onDays?.(days);
    },
    onLater: (later) => {
      lastLater = later;
      if (!holding) onLater?.(later, shown);
    },
  });
  const url = closingsUrl(data.files);
  // The worker fetched a newer copy in the background: read it (from its cache) and relight.
  const stopUpdates = onDataUpdate((updated) => {
    if (updated === url) void live.refresh();
  });
  return {
    filter(next) {
      if (sameFilter(next, shown)) return;
      shown = next;
      if (!holding && lastLater !== null) onLater?.(lastLater, shown);
      if (lit === null) return;
      light(lit, false);
      count();
    },
    hold(next) {
      const was = holding;
      holding = next;
      if (next) {
        // Whatever was queued to paint lands no more; a replay names its own day.
        paints += 1;
        if (!was) {
          onDays?.(null);
          onLater?.(null, shown);
        }
        return;
      }
      if (!was) return;
      light(lit ?? NOTHING_LIT, false);
      counted = lit === null ? null : countShown(lit, shown);
      onShown?.(lastShown);
      onCounts?.(counted);
      onDays?.(lastDays);
      onLater?.(lastLater, shown);
    },
    stop() {
      live.stop();
      stopUpdates();
    },
  };
}

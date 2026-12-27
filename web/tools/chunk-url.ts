/**
 * The URL of the chunk a module is built into, as a module of its own:
 *
 * - `virtual:snowlight/maplibre-url`, MapLibre's page module
 *   (src/map/basemap/load.ts), which the map asks for ahead of running it,
 *   with a module preload, so its download starts with the map's others; it
 *   runs only once MapLibre's shared module has run, in a task of its own.
 * - `virtual:snowlight/url-store-url`, the address store
 *   (src/state/late-url-store.ts), asked for again under a new address after
 *   a failed download, as a browser may keep a module that failed for good.
 * - `virtual:snowlight/copy-format-url`, the formatters (src/copy-format.ts),
 *   which the page fetches, again after a failed download, before it imports
 *   them and the menu, the panel and the update time that run them
 *   (src/app/late-formats.ts).
 *
 * The build names a chunk after its content: the module holds a marker that
 * each chunk carrying it has replaced, as the chunks are written, by the
 * chunk's file name as the bundler has it then (a placeholder it fills in
 * with the final name, and counts in the name of the chunk that refers to
 * it). The dev server serves the module under its source path.
 *
 * And the files a module's chunk needs, as a module of its own
 * (`virtual:snowlight/files/<name>`, chunkFiles below): the code a panel
 * loads when it is first needed (app/late-code.ts), whose files are fetched
 * before the module is imported, again after a failed download.
 */
import path from 'node:path';

import type { Plugin } from 'vite';

export const MAPLIBRE_URL_MODULE = 'virtual:snowlight/maplibre-url';
export const URL_STORE_URL_MODULE = 'virtual:snowlight/url-store-url';
export const COPY_FORMAT_URL_MODULE = 'virtual:snowlight/copy-format-url';

/** A chunk as the bundler has rendered it, as far as these plugins read it. */
interface RenderedChunk {
  readonly fileName: string;
  readonly facadeModuleId?: string | null;
  readonly moduleIds?: readonly string[];
  /** The chunks it imports statically. */
  readonly imports?: readonly string[];
  readonly isEntry?: boolean;
}

/** The chunk built from `module`, or else the one it is shared in (the formatters'). */
function chunkOf(chunks: readonly RenderedChunk[], module: string): RenderedChunk | undefined {
  return (
    chunks.find((candidate) => candidate.facadeModuleId === module) ??
    chunks.find((candidate) => candidate.moduleIds?.includes(module) === true)
  );
}

/** `target`'s path relative to the chunk `from`, as an import in it would write it. */
function relativeTo(from: string, target: string): string {
  const relative = path.posix.relative(path.posix.dirname(from), target);
  return relative.startsWith('.') ? relative : `./${relative}`;
}

/** The URL of the chunk built from `source` (from the web root), as the module `id`. */
export function chunkUrl(id: string, source: string): Plugin {
  const resolvedId = `\0${id}`;
  const name = path.posix.basename(source).replace(/\.\w+$/u, '');
  /** Stands for the chunk's path relative to the chunk that asks for it, until the chunks are written. */
  const marker = `__SNOWLIGHT_${name.toUpperCase().replace(/\W/gu, '_')}_CHUNK__`;
  let root = '';
  let building = false;
  return {
    name: `snowlight:${name}-url`,
    configResolved(config) {
      root = config.root;
      building = config.command === 'build';
    },
    resolveId(request) {
      return request === id ? resolvedId : null;
    },
    load(request) {
      if (request !== resolvedId) return null;
      if (!building) {
        return `export default new URL(${JSON.stringify(source)}, new URL(import.meta.env.BASE_URL, location.href)).href;\n`;
      }
      // Through a name, not a literal: Vite takes a literal there for a file it copies over.
      return `const chunk = ${JSON.stringify(marker)};\nexport default new URL(chunk, import.meta.url).href;\n`;
    },
    renderChunk(code, chunk, _options, meta) {
      if (!code.includes(marker)) return null;
      const target = chunkOf(Object.values(meta.chunks), path.join(root, source));
      if (target === undefined) {
        throw new Error(`snowlight:${name}-url: no chunk is built from ${source}`);
      }
      return {
        code: code.split(marker).join(relativeTo(chunk.fileName, target.fileName)),
        map: null,
      };
    },
  };
}

/** Where the modules a page loads when first needed are listed by their files (chunkFiles). */
export const FILES_MODULE_PREFIX = 'virtual:snowlight/files/';

/**
 * The chunks whose dynamic import adds no module preloads (chunkFiles' `preloads`), by file name,
 * as last built.
 */
const unpreloaded = new Set<string>();

/**
 * The module preloads Vite's preload helper adds for a dynamic import of `fileName`
 * (build.modulePreload.resolveDependencies), given `deps`. A module whose files the page fetches
 * before it imports it (chunkFiles) keeps them: a fetch puts a file in the browser's cache and no
 * more, so without them the import asks for its chunks one level of their imports at a time, each
 * level waiting on a turn of the page's main thread, which a map in flight gives up a frame at a
 * time (a ZIP code's panel picked as the map flies came about a fifth later). With them the
 * browser asks for every chunk at once, from its cache, and the import's own request for each is
 * the one its preload made: nothing more is asked for that could fail. None for a module whose
 * chunkFiles says so (LATE_MODULES: the app's own code), nor for unpreloadedImports'.
 */
export function preloadsFor(fileName: string, deps: string[]): string[] {
  return unpreloaded.has(fileName) ? [] : deps;
}

/**
 * The files of the chunk built from `source` (from the web root) that the
 * chunk asking for them may not have yet, as the module
 * `virtual:snowlight/files/<name>`: a list of their URLs. They are the chunk
 * and every chunk it imports, and every chunk those import, but for the chunk
 * asking, the chunks it imports (in already, as it runs), and the page's
 * entry: what a browser fetches to run the module once it is imported. Nor
 * are the chunks of the modules `after` (from the web root), which the page
 * imports first, and every chunk those import: the browser has asked for
 * each as a module by then, which decides whether the page has it, so a
 * fetch of it would come too late to help. Its style sheets are not among
 * them: the bundler names them only after the chunks are written (Vite's
 * preload helper adds them as the module is imported). The dev server, which
 * serves each source file apart, lists none. With `preloads` false, a dynamic
 * import of the chunk adds no module preloads (preloadsFor). `source` may be a
 * list: then the files of every one of them, each file once.
 */
export function chunkFiles(
  name: string,
  source: string | readonly string[],
  after: readonly string[] = [],
  preloads = true,
): Plugin {
  const id = `${FILES_MODULE_PREFIX}${name}`;
  const resolvedId = `\0${id}`;
  const sources = typeof source === 'string' ? [source] : source;
  /** Stands for the files, relative to the chunk that asks for them, until the chunks are written. */
  const marker = `__SNOWLIGHT_${name.toUpperCase().replace(/\W/gu, '_')}_FILES__`;
  let root = '';
  let building = false;
  return {
    name: `snowlight:${name}-files`,
    configResolved(config) {
      root = config.root;
      building = config.command === 'build';
    },
    buildStart() {
      unpreloaded.clear();
    },
    resolveId(request) {
      return request === id ? resolvedId : null;
    },
    load(request) {
      if (request !== resolvedId) return null;
      if (!building) return 'export default [];\n';
      // Through a name, as chunkUrl's: the list is written in once the chunks are named.
      return `const files = ${JSON.stringify(marker)};\nexport default files === "" ? [] : files.split(" ").map((file) => new URL(file, import.meta.url).href);\n`;
    },
    renderChunk(code, chunk, _options, meta) {
      if (!code.includes(marker)) return null;
      const chunks: readonly RenderedChunk[] = Object.values(meta.chunks);
      const targets = sources.map((each) => {
        const target = chunkOf(chunks, path.join(root, each));
        if (target === undefined) {
          throw new Error(`snowlight:${name}-files: no chunk is built from ${each}`);
        }
        return target;
      });
      const named = new Map(chunks.map((each) => [each.fileName, each]));
      /** `start` and every chunk it imports, nearest first. */
      const reach = (start: string): string[] => {
        const found = [start];
        for (const fileName of found) {
          for (const next of named.get(fileName)?.imports ?? []) {
            if (!found.includes(next)) found.push(next);
          }
        }
        return found;
      };
      const there = new Set(reach(chunk.fileName));
      for (const each of chunks) if (each.isEntry === true) there.add(each.fileName);
      for (const first of after) {
        const asked = chunkOf(chunks, path.join(root, first));
        if (asked === undefined) {
          throw new Error(`snowlight:${name}-files: no chunk is built from ${first}`);
        }
        for (const fileName of reach(asked.fileName)) there.add(fileName);
      }
      // Relative to the chunk asking, as a URL takes them: no "./" before one beside it.
      const files = [...new Set(targets.flatMap((target) => reach(target.fileName)))]
        .filter((fileName) => !there.has(fileName))
        .map((fileName) => path.posix.relative(path.posix.dirname(chunk.fileName), fileName));
      return { code: code.split(marker).join(files.join(' ')), map: null };
    },
    // Before Vite's own plugins write the preloads into the chunks: they ask preloadsFor.
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((output) => output.type === 'chunk');
      for (const each of preloads ? [] : sources) {
        const target = chunkOf(chunks, path.join(root, each));
        if (target !== undefined) unpreloaded.add(target.fileName);
      }
    },
  };
}

/**
 * The dynamic imports of `sources` (from the web root) add no module preloads (preloadsFor): for
 * code the page's first script imports and hardly anyone opens, whose list every visitor would
 * download in that script (e2e/shell.spec.ts FIRST_SCRIPT_GZIP_BUDGET). Vite keeps their sheets.
 */
export function unpreloadedImports(...sources: readonly string[]): Plugin {
  let root = '';
  return {
    name: 'snowlight:unpreloaded-imports',
    configResolved(config) {
      root = config.root;
    },
    // Before Vite's own plugins write the preloads into the chunks: they ask preloadsFor.
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((output) => output.type === 'chunk');
      for (const source of sources) {
        const target = chunkOf(chunks, path.join(root, source));
        if (target === undefined) throw new Error(`snowlight:unpreloaded-imports: no ${source}`);
        unpreloaded.add(target.fileName);
      }
    },
  };
}

/** MapLibre's page module, as the site imports it (src/map/basemap/maplibre.ts). */
export function maplibreUrl(): Plugin {
  return chunkUrl(MAPLIBRE_URL_MODULE, 'src/map/basemap/maplibre.ts');
}

/** The address store, as the site imports it (src/state/url-store.ts). */
export function urlStoreUrl(): Plugin {
  return chunkUrl(URL_STORE_URL_MODULE, 'src/state/url-store.ts');
}

/** The formatters, as the site imports them (src/copy-format.ts). */
export function copyFormatUrl(): Plugin {
  return chunkUrl(COPY_FORMAT_URL_MODULE, 'src/copy-format.ts');
}

/** What a link to a school needs the code of to show its answer (src/app/opener.ts), and a district's. */
const OPEN_SCHOOL = [
  'src/state/url-store.ts',
  'src/app/boot.ts',
  'src/copy-format.ts',
  'src/app/school.ts',
  'src/ui/DetailPanel.svelte',
  'src/data/open.ts',
  'src/app/near-tiles.ts',
] as const;
const OPEN_DISTRICT = [
  'src/state/url-store.ts',
  'src/app/boot.ts',
  'src/copy-format.ts',
  'src/app/school.ts',
  'src/app/district.ts',
  'src/ui/district-host.ts',
  'src/data/open.ts',
  'src/app/near-tiles.ts',
] as const;

/**
 * The modules the page loads when they are first needed whose files are
 * fetched before each is imported (app/late-code.ts), by the name their list
 * goes under: the app's own (app/boot.ts), each panel's code and view, search's, and the
 * data code the map's glow reads with, whose chunks the panels' code imports.
 * Each is its source, or its source and the modules the page imports before it
 * (chunkFiles' `after`), and whether its import adds module preloads (chunkFiles'
 * `preloads`, by default true).
 */
export const LATE_MODULES: Readonly<
  Record<
    string,
    | string
    | {
        readonly source: string | readonly string[];
        readonly after: readonly string[];
        readonly preloads?: boolean;
      }
  >
> = {
  // The address store, imported as the page starts, and the map's code, imported as it first
  // paints (src/map/basemap/load.ts), ask for the chunks they share with the app's code before
  // it is asked for: a chunk one of them failed may be lost to the page however it is fetched after
  // (index.html snowlightLost loads the page again for it).
  // Its import adds no module preloads: the page's first script imports it, and their list would
  // cost that script bytes its budget does not have (e2e/shell.spec.ts).
  boot: {
    source: 'src/app/boot.ts',
    after: [
      'src/state/url-store.ts',
      'src/map/basemap/index.ts',
      'src/map/basemap/school-tiles.ts',
    ],
    preloads: false,
  },
  school: 'src/app/school.ts',
  area: 'src/app/area.ts',
  district: 'src/app/district.ts',
  'district-host': 'src/ui/district-host.ts',
  'detail-panel': 'src/ui/DetailPanel.svelte',
  'area-panel': 'src/ui/AreaPanel.svelte',
  // What a link's page asks for only once the map around its place is drawn (app/boot.ts later).
  'mode-host': 'src/modes/host.ts',
  'school-taps': 'src/map/school-taps.ts',
  // Search's client and its results list, and the account sheet (app/boot.ts).
  search: 'src/search/index.ts',
  'search-results': 'src/ui/SearchResults.svelte',
  'account-sheet': 'src/ui/account/AccountSheet.svelte',
  // A past day on the map, with the bar that names it (app/boot.ts).
  replay: 'src/app/replay.ts',
  // The menu, and what the published files give it; and the line naming the day the map shows.
  'menu-host': 'src/ui/menu-host.ts',
  menu: 'src/app/menu.ts',
  'map-day-host': 'src/ui/map-day-host.ts',
  // The data code the map's glow and the directory read with (app/data.ts): the school panel's
  // code imports the same chunks.
  directory: 'src/data/directory.ts',
  'pwa-data': 'src/pwa/data.ts',
  live: 'src/data/live.ts',
  closings: 'src/data/closings.ts',
  // What a link to one school, or one district, shows its answer with, and the map after it: asked
  // for from the page's head, all at once (src/app/opener.ts).
  'open-school': { source: OPEN_SCHOOL, after: [] },
  'open-district': { source: OPEN_DISTRICT, after: [] },
  'open-map': {
    source: [
      'src/map/basemap/maplibre-shared.ts',
      'src/map/basemap/maplibre.ts',
      'src/map/basemap/index.ts',
      'src/map/basemap/maplibre-worker.ts',
      'src/map/basemap/street-tiles.ts',
      'src/map/basemap/school-tiles.ts',
      'src/map/glow-mount.ts',
    ],
    after: OPEN_SCHOOL,
  },
};

/** The files of each of LATE_MODULES, as `virtual:snowlight/files/<name>`. */
export function lateModuleFiles(): Plugin[] {
  return Object.entries(LATE_MODULES).map(([name, module]) =>
    typeof module === 'string'
      ? chunkFiles(name, module)
      : chunkFiles(name, module.source, module.after, module.preloads),
  );
}

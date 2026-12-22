/**
 * The data files this build ships, listed for the page at build time.
 *
 * The pipeline's outputs are staged into public/data/ before a build; Vite
 * serves that folder in dev and preview and copies it into the build as
 * data/. This plugin lists what is there as the module
 * `virtual:snowlight/data-files`, so the page only ever asks for files that
 * exist: a request for a missing one is a 404, which the browser reports as a
 * console error. With nothing staged the list is empty, and the page reads
 * no data at all: no closings, no directory, no search index.
 *
 * Files the pipeline keeps next to its outputs for itself (*.internal.json)
 * and dotfiles are never published: they are left off the list, removed from
 * the build's data/ after Vite copies the folder in, and not served in dev.
 *
 * A file may be published under a name with a content hash in it
 * (src/data/paths.ts); two files with the same plain name, such as two
 * stagings' copies of the directory, fail the build.
 *
 * A build that ships a directory also writes the list as data/files.json
 * (FILES_LIST), for a reader that cannot take it from the page's scripts: the
 * iPhone app. The page never reads it, and the service worker keeps no copy
 * (src/pwa/config.ts NETWORK_ONLY_DATA): its name is plain, and every deploy
 * writes it again.
 *
 * `ship: false` makes a build with no data whatever is staged: nothing is
 * listed, data/ is left out of the build and the dev server serves none of it
 * (SNOWLIGHT_DATA=none in vite.config.ts; the end-to-end tests' own build).
 */
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { Plugin } from 'vite';

import { isAreaShard } from '../src/data/areas-format.ts';
import { isDetailShard } from '../src/data/details-format.ts';
import { plainPath } from '../src/data/paths.ts';
import { checkedLiveFallback, checkedLiveRoot } from '../src/pwa/config.ts';
import type { DirectoryStamp } from '../src/types/generated/index.ts';

export const DATA_FILES_MODULE = 'virtual:snowlight/data-files';
const RESOLVED_ID = `\0${DATA_FILES_MODULE}`;

/** The list of the data files, as the build writes it under data/ (filesList). */
export const FILES_LIST = 'files.json';

/** The directory, by its plain name. */
const META = 'schools/meta.json';

/** The pipeline's own records: never published. */
const INTERNAL_SUFFIX = '.internal.json';

/** Whether a file or folder name under data/ is one the site publishes. */
export function isPublished(name: string): boolean {
  return !name.startsWith('.') && !name.endsWith(INTERNAL_SUFFIX);
}

/**
 * Every file under `dir`, as sorted POSIX paths relative to it; [] when it
 * does not exist. `published` picks the files the site publishes (the
 * default) or the ones it never does, with the unpublished folders' contents.
 */
export function listDataFiles(dir: string, published = true): string[] {
  const found: string[] = [];
  const walk = (folder: string, prefix: string, inside: boolean): void => {
    let entries;
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const relative = `${prefix}${entry.name}`;
      const kept = inside && isPublished(entry.name);
      if (entry.isDirectory()) walk(path.join(folder, entry.name), `${relative}/`, kept);
      else if (entry.isFile() && kept === published) found.push(relative);
    }
  };
  walk(dir, '', true);
  return found.sort();
}

/** Removes from a copy of data/ what the site never publishes; returns the files removed. */
export function removeUnpublished(dir: string): string[] {
  const removed = listDataFiles(dir, false);
  const walk = (folder: string): void => {
    let entries;
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const at = path.join(folder, entry.name);
      if (!isPublished(entry.name)) rmSync(at, { recursive: true, force: true });
      else if (entry.isDirectory()) walk(at);
    }
  };
  walk(dir);
  return removed;
}

/** Published files that share a plain name, as "plain: a, b" lines; [] when none do. */
export function clashingFiles(files: readonly string[]): string[] {
  const byPlain = new Map<string, string[]>();
  for (const file of files) {
    const plain = plainPath(file);
    byPlain.set(plain, [...(byPlain.get(plain) ?? []), file]);
  }
  return [...byPlain]
    .filter(([, published]) => published.length > 1)
    .map(([plain, published]) => `${plain}: ${published.join(', ')}`);
}

/**
 * The files the page asks for by name, of those published: all but the
 * school detail shards and the area shards, hundreds of files the page finds
 * through their indexes (src/data/details-format.ts, src/data/areas-format.ts),
 * which are listed.
 */
export function listedDataFiles(files: readonly string[]): string[] {
  return files.filter((file) => !isDetailShard(file) && !isAreaShard(file));
}

/** The module's source for a list of files. */
export function dataFilesModule(files: readonly string[]): string {
  return `export const DATA_FILES = Object.freeze(${JSON.stringify(files)});\n`;
}

/** The directory's stamp, as meta.json gives it; null for anything that is not a directory. */
export function stampOf(meta: unknown): DirectoryStamp | null {
  if (typeof meta !== 'object' || meta === null) return null;
  const { generated_on: day, count, districts } = meta as Record<string, unknown>;
  const ids = (districts as { ids?: unknown } | null)?.ids;
  if (typeof day !== 'string' || typeof count !== 'number' || !Array.isArray(ids)) return null;
  return { generated_on: day, schools: count, districts: ids.length };
}

/** What data/files.json holds. */
export interface FilesList {
  readonly schema_version: 1;
  /** The directory the build ships, as live files name theirs. */
  readonly directory: DirectoryStamp;
  /** The files the page asks for (listedDataFiles): each plain name, and the name it is under. */
  readonly files: Readonly<Record<string, string>>;
  /**
   * Where the page reads the live files from: the build's live root, and the second one it asks
   * when the first does not answer (src/data/live-roots.ts). Null where the build names none; with
   * no root, the live files are the site's own, under data/.
   */
  readonly live: { readonly root: string | null; readonly fallback: string | null };
}

/** data/files.json for the published `files` of `directory`, in a build with these variables. */
export function filesList(
  files: readonly string[],
  directory: DirectoryStamp,
  env: Readonly<Record<string, unknown>> | undefined,
): FilesList {
  return {
    schema_version: 1,
    directory,
    files: Object.fromEntries(listedDataFiles(files).map((file) => [plainPath(file), file])),
    live: { root: checkedLiveRoot(env), fallback: checkedLiveFallback(env) },
  };
}

/** A request's path, decoded; the raw path when it does not decode. */
function sitePath(url: string): string {
  const raw = url.split(/[?#]/, 1)[0] ?? '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export interface DataFilesOptions {
  /** False to ship no data, whatever is staged. Default true. */
  readonly ship?: boolean;
}

/** The plugin, for data published under `dataDir` ("data/") of the site. */
export function dataFiles(dataDir: string, options: DataFilesOptions = {}): Plugin {
  const ship = options.ship ?? true;
  let dir = '';
  /** data/ in the build output, when the build copies the public folder there. */
  let builtDir = '';
  /** The site path of data/, for the dev server. */
  let dataPath = '';
  /** The build's VITE_ variables, which name its live roots. */
  let env: Readonly<Record<string, unknown>> | undefined;
  return {
    name: 'snowlight:data-files',
    configResolved(config) {
      dir = config.publicDir === '' ? '' : path.join(config.publicDir, dataDir);
      builtDir =
        dir !== '' && config.build.copyPublicDir
          ? path.join(path.resolve(config.root, config.build.outDir), dataDir)
          : '';
      dataPath = `${config.base.endsWith('/') ? config.base : `${config.base}/`}${dataDir}`;
      env = config.env as Readonly<Record<string, unknown>> | undefined;
    },
    // Vite copies the whole public folder into the build before it writes: take back what is not
    // published, and list the rest beside it. With no directory there is nothing to list.
    writeBundle() {
      if (builtDir === '') return;
      if (!ship) {
        rmSync(builtDir, { recursive: true, force: true });
        return;
      }
      removeUnpublished(builtDir);
      const files = listDataFiles(dir);
      const meta = files.find((file) => plainPath(file) === META);
      if (meta === undefined) return;
      const directory = stampOf(JSON.parse(readFileSync(path.join(dir, meta), 'utf8')) as unknown);
      if (directory === null) return;
      writeFileSync(
        path.join(builtDir, FILES_LIST),
        JSON.stringify(filesList(files, directory, env)),
      );
    },
    resolveId(id) {
      return id === DATA_FILES_MODULE ? RESOLVED_ID : null;
    },
    load(id) {
      if (id !== RESOLVED_ID) return null;
      const files = dir === '' || !ship ? [] : listDataFiles(dir);
      const clashes = clashingFiles(files);
      if (clashes.length > 0) {
        this.error(
          `${dataDir} holds more than one copy of a file; stage it again (npm run stage):\n${clashes.join('\n')}`,
        );
      }
      return dataFilesModule(listedDataFiles(files));
    },
    configureServer(server) {
      if (dir === '') return;
      // What the build leaves out, the dev server does not serve either.
      server.middlewares.use((request, response, next) => {
        const pathname = sitePath(request.url ?? '');
        if (!pathname.startsWith(dataPath)) {
          next();
          return;
        }
        const names = pathname.slice(dataPath.length).split('/');
        if (ship && names.every((name) => name === '' || isPublished(name))) {
          next();
          return;
        }
        response.statusCode = 404;
        response.end();
      });
      // Staging data while the dev server runs changes the list: reload the page with the new one.
      const onChange = (file: string): void => {
        if (!path.resolve(file).startsWith(path.resolve(dir) + path.sep)) return;
        const module = server.moduleGraph.getModuleById(RESOLVED_ID);
        if (module !== undefined) server.moduleGraph.invalidateModule(module);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', onChange);
      server.watcher.on('unlink', onChange);
    },
  };
}

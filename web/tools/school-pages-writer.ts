/**
 * The school pages' writer (docs/school-pages.md): the build (tools/school-pages.ts) runs this
 * file as a Node process of its own, which loads the builder (src/pages/build.ts) from its
 * source, reads the directory staged in public/data/ and the live files, writes every page, list
 * and sitemap into the build's folder, and sends the build the counts for its log.
 *
 * A process of its own, so that the builder's modules are loaded by Node alone, as `npm run build`
 * loads them, whatever process runs the build. The e2e specs build the site inside Playwright's
 * workers, whose loader compiles each module they import and keeps what it compiles in a folder
 * that every worker reads and writes; when two workers built at once, one read a module there
 * that the other had begun to write but not yet written, an empty module, and its build stopped:
 * "The requested module './slug.ts' does not provide an export named 'INDEX_PATH'" (CI, Dec 12;
 * '../text/school-names.ts' and 'stateOfId' on Dec 7).
 *
 * The pages are made with the school panel's own modules (src/data/school-day.ts and the rest),
 * which are typed for the browser: they are loaded here by Node from their source, so this
 * file's types (tsconfig.node.json) stay Node's.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { dayAfterLent } from './day-after-switch.ts';
import { SENT_FILE, indexNowSettings, pickAddresses } from './indexnow.ts';
import type { Changed } from './indexnow.ts';
import type { StagedFiles } from './school-pages.ts';
import { stagedNaming } from './school-names.ts';
import type { AddressStates } from '../src/one-address.ts';
import type { NameFixes } from '../src/text/school-names.ts';

/** The builder's inputs and outputs (src/pages/build.ts; tests/school-pages.test.ts holds the two to one shape). */
export interface PagesInputs {
  readonly meta: unknown;
  readonly detailsIndex: unknown;
  readonly points?: ArrayBuffer | null;
  readonly shard: (name: string) => unknown;
  readonly fixes: NameFixes;
  readonly alike: readonly string[];
  readonly closings: unknown;
  readonly predictions: unknown;
  readonly standing: unknown;
  readonly builtAt: Date;
  readonly css: string;
  readonly live?: string;
  readonly map?: string;
  readonly addresses?: AddressStates;
  readonly developers?: boolean;
  readonly seen?: unknown;
  readonly keep?: (seen: object, changed: readonly Changed[]) => void;
  readonly over?: () => boolean;
  readonly front?: (markup: string) => void;
}

export interface PagesBuilder {
  readonly PAGE_CSS: string;
  /** Hands each file to `write` as it is made; returns the counts for the build's log. */
  buildPages(
    inputs: PagesInputs,
    write: (file: string, text: string) => void,
  ): { readonly nearLeftOut: boolean };
}

/** What the build asks of the writer: plain data, given to its process as its one argument. */
export interface PagesJob {
  /** The web root, where src/pages/build.ts is. */
  readonly root: string;
  /** The staged directory (public/data/) and its files there. */
  readonly dataDir: string;
  readonly staged: StagedFiles;
  /** The live files' folder. */
  readonly liveDir: string;
  /** When the build ran, as an ISO time. */
  readonly builtAt: string;
  /** The live refresh's address, in a build that names a live root (the build writes it). */
  readonly live?: string;
  /** The script that opens the live map on a page (tools/page-takeover.ts; the build writes it). */
  readonly map?: string;
  /** The states whose pages name it (src/one-address.ts). */
  readonly addresses: AddressStates;
  /** Whether the page for developers is built after this, so /about/ and the sitemap name it; default no. */
  readonly developers?: boolean;
  /** The build's folder, which the pages are written into. */
  readonly outDir: string;
  /** The folder of what the last build saw of every page (SEEN_FILE), outside the site. */
  readonly seenDir: string;
  /** The most bytes the whole site may hold; default SITE_BYTES_MOST. */
  readonly mostBytes?: number;
}

/**
 * The most bytes the site may hold, the pages and everything else in the build's folder. GitHub
 * Pages allows 1 GB; the 50 MB between are for what a deploy adds after the pages (/post) and for
 * a storm larger than any measured. A build over it leaves "Near here" out of the school pages
 * (src/pages/build.ts) and says so in its log: it never stops a deploy.
 */
export const SITE_BYTES_MOST = 950_000_000;

/**
 * What the last build saw of each page (src/pages/changes.ts), read as a build starts, and what
 * this one saw written in its place, for the next. The deploy keeps it from run to run
 * (.github/workflows/preview.yml); a build that finds none dates no page.
 */
export const SEEN_FILE = 'seen.json';

/** What the writer sends the build: the counts for its log, or why it stopped. */
export type PagesReply =
  | { readonly summary: object; /** The front page's paragraph. */ readonly front: string }
  | { readonly error: string };

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8')) as unknown;
}

/** A file's bytes, as an array buffer of their own. */
function bytesOf(file: string): ArrayBuffer {
  return new Uint8Array(readFileSync(file)).buffer;
}

/** A live file's JSON, or null when it is not there or does not parse. */
function liveJson(dir: string, file: string): unknown {
  try {
    return readJson(path.join(dir, file));
  } catch {
    return null;
  }
}

/**
 * The pages' style sheet's address: named by its content, as the site's other files are, and short,
 * since each of 136,000 pages has it.
 */
export function cssPath(css: string): string {
  return `/pages/${createHash('sha256').update(css).digest('hex').slice(0, 6)}.css`;
}

/** The inputs for the directory staged in `dataDir` and the live files in `liveDir`. */
export function pagesInputs(
  dataDir: string,
  staged: StagedFiles,
  liveDir: string,
  builtAt: Date,
  css: string,
): PagesInputs {
  const folder = path.join(dataDir, path.dirname(staged.detailsIndex));
  const { fixes, alike } = stagedNaming(dataDir);
  const predictions = liveJson(liveDir, 'predictions/latest.json');
  const stamp = standingStamp(predictions);
  return {
    meta: readJson(path.join(dataDir, staged.meta)),
    detailsIndex: readJson(path.join(dataDir, staged.detailsIndex)),
    points: staged.points === undefined ? null : bytesOf(path.join(dataDir, staged.points)),
    shard: (name) => readJson(path.join(folder, name)),
    fixes,
    alike,
    closings: liveJson(liveDir, 'live/closings.json'),
    predictions,
    standing: stamp === null ? null : liveJson(liveDir, `predictions/standing/${stamp}.json`),
    builtAt,
    css: cssPath(css),
  };
}

/** The standing file's stamp a predictions file names (data/standing.ts), or null. */
export function standingStamp(predictions: unknown): string | null {
  const stamp = (predictions as { standing?: unknown } | null)?.standing;
  return typeof stamp === 'string' && /^[0-9a-f]{12}$/u.test(stamp) ? stamp : null;
}

/** The bytes of every file under `folder`. */
function bytesUnder(folder: string): number {
  return readdirSync(folder, { recursive: true, withFileTypes: true }).reduce(
    (sum, entry) =>
      entry.isFile() ? sum + statSync(path.join(entry.parentPath, entry.name)).size : sum,
    0,
  );
}

/** A writer of files under `outDir`, each folder made once. */
export function pagesWriter(outDir: string): (file: string, text: string) => void {
  const made = new Set<string>();
  return (file, text) => {
    const target = path.join(outDir, file);
    const folder = path.dirname(target);
    if (!made.has(folder)) {
      mkdirSync(folder, { recursive: true });
      made.add(folder);
    }
    writeFileSync(target, text);
  };
}

/** "966.0 MB", as GitHub's limits count them. */
function megabytes(bytes: number): string {
  return `${(bytes / 1e6).toFixed(1)} MB`;
}

/**
 * Lets Node load the site's modules from their source: their relative imports name no extension
 * ("../copy-format") or a folder ("../types/generated"), as the bundler reads them.
 */
function hookSiteImports(): void {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      try {
        return nextResolve(specifier, context);
      } catch (error) {
        if (!/^\.\.?\//u.test(specifier) || /\.[cm]?[jt]s$/u.test(specifier)) throw error;
        try {
          return nextResolve(`${specifier}.ts`, context);
        } catch {
          return nextResolve(`${specifier}/index.ts`, context);
        }
      }
    },
  });
}

/**
 * The builder, loaded from its source under `root` (the web folder), with the forecast's setting
 * the panel's words read (src/app/steps.ts), which the bundler gives the site (vite.config.ts): a
 * page then says what the panel says.
 */
async function loadBuilder(root: string): Promise<PagesBuilder> {
  hookSiteImports();
  Object.assign(globalThis, { __DAY_AFTER_LENT__: dayAfterLent() });
  const url = pathToFileURL(path.join(root, 'src', 'pages', 'build.ts')).href;
  return (await import(url)) as PagesBuilder;
}

/** Writes the pages `job` asks for, the style sheet first; the reply: the counts and the front's words. */
async function writePages(job: PagesJob): Promise<{ summary: object; front: string }> {
  const builder = await loadBuilder(job.root);
  const read = pagesInputs(
    job.dataDir,
    job.staged,
    job.liveDir,
    new Date(job.builtAt),
    builder.PAGE_CSS,
  );
  const write = pagesWriter(job.outDir);
  write(read.css.slice(1), builder.PAGE_CSS);
  const most = job.mostBytes ?? SITE_BYTES_MOST;
  let siteBytes = 0;
  let front = '';
  const inputs: PagesInputs = {
    ...read,
    ...(job.live === undefined ? {} : { live: job.live }),
    ...(job.map === undefined ? {} : { map: job.map }),
    addresses: job.addresses,
    developers: job.developers === true,
    seen: liveJson(job.seenDir, SEEN_FILE),
    keep: (seen, changed) => {
      mkdirSync(job.seenDir, { recursive: true });
      writeFileSync(path.join(job.seenDir, SEEN_FILE), JSON.stringify(seen));
      // The addresses for IndexNow, while its switch is on; no record at all while it is off.
      const sent = path.join(job.seenDir, SENT_FILE);
      if (indexNowSettings(path.join(job.root, 'indexnow.json')).on) {
        const before = liveJson(job.seenDir, SENT_FILE);
        writeFileSync(sent, JSON.stringify(pickAddresses(changed, before, new Date(job.builtAt))));
      } else rmSync(sent, { force: true });
    },
    over: () => {
      siteBytes = bytesUnder(job.outDir);
      return siteBytes > most;
    },
    front: (markup) => {
      front = markup;
    },
  };
  const summary = builder.buildPages(inputs, write);
  if (siteBytes <= most) return { summary: { ...summary, siteBytes }, front };
  const now = summary.nearLeftOut ? bytesUnder(job.outDir) : siteBytes;
  const done = summary.nearLeftOut
    ? `so this build's school pages have no "Near here": it is now ${megabytes(now)}${now > most ? ', still over' : ''}`
    : 'and its school pages have no "Near here" to leave out';
  process.stdout.write(
    `::warning::school pages: the site came to ${megabytes(siteBytes)}, over ${megabytes(most)}, ${done}\n`,
  );
  return { summary: { ...summary, siteBytes: now }, front };
}

// Run by the build as a process of its own (tools/school-pages.ts runWriter): the job is its one
// argument, and the reply goes back over the channel the build opened for it.
if (import.meta.main) {
  let reply: PagesReply;
  try {
    reply = await writePages(JSON.parse(process.argv[2] ?? '') as PagesJob);
  } catch (error) {
    reply = { error: error instanceof Error ? (error.stack ?? error.message) : String(error) };
    process.exitCode = 1;
  }
  process.send?.(reply);
}

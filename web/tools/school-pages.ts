/**
 * The school pages (docs/school-pages.md): on the open site, one plain HTML page for each school
 * on the map, each district, each state and each state's private schools, and the list of states
 * at /schools/, with the sitemaps, robots.txt and /llms.txt (src/pages/build.ts makes them). They
 * are written in the same build as the site, after it, from the directory staged in public/data/
 * (npm run stage) and the live files fetched just before it (scripts/fetch-live.mjs, into
 * .live/, or the folder SNOWLIGHT_PAGES_LIVE names): closings, predictions and the standing file
 * the predictions file names, which the school panel reads for its why.
 *
 * Nothing is written while the site is locked (siteOpen): with the waitlist on, with the code
 * screen in index.html, under any base path but "/", or in a build that ships no directory. The
 * build then keeps public/robots.txt as it is and writes no page, sitemap or llms.txt.
 *
 * The pages live under schools/, districts/, sitemaps/ and pages/ (their style sheet), away from
 * assets/: the service worker neither precaches nor routes them, and its navigation fallback
 * answers the root alone, so a visit to a school's address always gets the school's page.
 *
 * The pages are made with the school panel's own modules (src/data/school-day.ts and the rest),
 * which are typed for the browser: they are loaded here when the pages are written, by Node from
 * their source, so this file's types (tsconfig.node.json) stay Node's.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { Plugin, ResolvedConfig } from 'vite';

import { plainPath } from '../src/data/paths.ts';
import { listDataFiles } from './data-files.ts';
import { stagedNaming } from './school-names.ts';
import type { NameFixes } from '../src/text/school-names.ts';

/** What decides whether the site is open, and so whether the pages are built. */
export interface SiteOpenInput {
  /** Whether the waitlist is off (waitlistSettings(...) === null). */
  readonly waitlistOff: boolean;
  /** The source web/index.html. */
  readonly indexHtml: string;
  /** The build's base path. */
  readonly base: string;
  /** Whether the build ships data (SNOWLIGHT_DATA is not "none"). */
  readonly ship: boolean;
  /** Whether a directory is staged (its meta.json and details index). */
  readonly staged: boolean;
}

/** Whether the pages are built: only on the open site, at the root, with a directory. */
export function siteOpen(input: SiteOpenInput): boolean {
  return (
    input.waitlistOff &&
    !input.indexHtml.includes('lock-form') &&
    input.base === '/' &&
    input.ship &&
    input.staged
  );
}

/** What a locked build never writes, and an open one always does (robots.txt aside). */
export const PAGE_PATHS: readonly string[] = [
  'schools',
  'districts',
  'sitemaps',
  'pages',
  'sitemap.xml',
  'llms.txt',
];

/** The details index's plain name (src/data/details-format.ts DETAILS_INDEX_PATH). */
const DETAILS_INDEX = 'schools/details/index.json';
const META = 'schools/meta.json';

/** The staged directory's files under data/, by their published names. */
export interface StagedFiles {
  readonly meta: string;
  readonly detailsIndex: string;
}

export function stagedFiles(dataDir: string): StagedFiles | null {
  const files = listDataFiles(dataDir);
  const meta = files.find((file) => plainPath(file) === META);
  const detailsIndex = files.find((file) => plainPath(file) === DETAILS_INDEX);
  return meta === undefined || detailsIndex === undefined ? null : { meta, detailsIndex };
}

/** The builder's inputs and outputs (src/pages/build.ts; tests/school-pages.test.ts holds the two to one shape). */
export interface PagesInputs {
  readonly meta: unknown;
  readonly detailsIndex: unknown;
  readonly shard: (name: string) => unknown;
  readonly fixes: NameFixes;
  readonly alike: readonly string[];
  readonly closings: unknown;
  readonly predictions: unknown;
  readonly standing: unknown;
  readonly builtAt: Date;
  readonly css: string;
}

export interface PagesBuilder {
  readonly PAGE_CSS: string;
  /** Hands each file to `write` as it is made; returns the counts for the build's log. */
  buildPages(inputs: PagesInputs, write: (file: string, text: string) => void): object;
}

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8')) as unknown;
}

/** A live file's JSON, or null when it is not there or does not parse. */
function liveJson(dir: string, file: string): unknown {
  try {
    return readJson(path.join(dir, file));
  } catch {
    return null;
  }
}

/** The pages' style sheet's address: named by its content, as the site's other files are. */
export function cssPath(css: string): string {
  return `/pages/page.${createHash('sha256').update(css).digest('hex').slice(0, 10)}.css`;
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

let hooked = false;

/**
 * Lets Node load the site's modules from their source: their relative imports name no extension
 * ("../copy-format") or a folder ("../types/generated"), as the bundler reads them.
 */
function hookSiteImports(): void {
  if (hooked) return;
  hooked = true;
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

/** The builder, loaded from its source under `root` (the web folder). */
export async function loadBuilder(root: string): Promise<PagesBuilder> {
  hookSiteImports();
  const url = pathToFileURL(path.join(root, 'src', 'pages', 'build.ts')).href;
  return (await import(url)) as PagesBuilder;
}

export interface SchoolPagesOptions {
  /** Whether the waitlist is off for this build (waitlistSettings(...) === null). */
  readonly waitlistOff: boolean;
  /** False when the build ships no data (SNOWLIGHT_DATA=none). */
  readonly ship: boolean;
  /** The web root, where index.html, src/ and .live/ are. */
  readonly root: string;
  /** The live files' folder; default `<root>/.live`. */
  readonly liveDir?: string;
  /** The page whose code screen locks the site; default `<root>/index.html`. */
  readonly indexFile?: string;
}

/** The Vite plugin, placed after dataFiles and schoolNames. */
export function schoolPages(options: SchoolPagesOptions): Plugin {
  let config: ResolvedConfig | null = null;
  return {
    name: 'snowlight:school-pages',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    closeBundle: {
      sequential: true,
      async handler() {
        if (config?.build.ssr !== false) return;
        const dataDir = config.publicDir === '' ? '' : path.join(config.publicDir, 'data');
        const staged = dataDir === '' ? null : stagedFiles(dataDir);
        const indexFile = options.indexFile ?? path.join(options.root, 'index.html');
        const open = siteOpen({
          waitlistOff: options.waitlistOff,
          // With no index.html to read, the site is taken to be locked.
          indexHtml: existsSync(indexFile) ? readFileSync(indexFile, 'utf8') : 'lock-form',
          base: config.base,
          ship: options.ship,
          staged: staged !== null,
        });
        if (!open || staged === null) return;
        const builder = await loadBuilder(options.root);
        const liveDir = options.liveDir ?? path.join(options.root, '.live');
        const inputs = pagesInputs(dataDir, staged, liveDir, new Date(), builder.PAGE_CSS);
        const write = pagesWriter(path.resolve(config.root, config.build.outDir));
        const summary = builder.buildPages(inputs, write);
        write(inputs.css.slice(1), builder.PAGE_CSS);
        config.logger.info(`school pages: ${JSON.stringify(summary)}`);
      },
    },
  };
}

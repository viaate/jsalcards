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
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import fredokaUnicode from '@fontsource-variable/fredoka/unicode.json' with { type: 'json' };
import geistUnicode from '@fontsource-variable/geist/unicode.json' with { type: 'json' };

import type { StagedFiles } from './school-pages.ts';
import { stagedNaming } from './school-names.ts';
import type { NameFixes } from '../src/text/school-names.ts';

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
  readonly season?: unknown;
  readonly builtAt: Date;
  readonly css: string;
  readonly live?: string;
}

export interface PagesBuilder {
  readonly PAGE_CSS: string;
  /** The script every page names in its head (src/pages/render.ts THEME_SCRIPT). */
  themeScript(): string;
  /** A page's markup without what HTML lets it leave out (src/pages/compact.ts). */
  compact(html: string): string;
  /** Hands each file to `write` as it is made; returns the counts for the build's log. */
  buildPages(inputs: PagesInputs, write: (file: string, text: string) => void): object;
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
  /** The build's folder, which the pages are written into. */
  readonly outDir: string;
}

/** What the writer sends the build: the counts for its log, or why it stopped. */
export type PagesReply = { readonly summary: object } | { readonly error: string };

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

/** A face the map loads, as the pages' style sheet names it: the build's own file for each part. */
const FACES = [
  { family: 'Geist Variable', weight: '100 900', file: 'geist', unicode: geistUnicode },
  { family: 'Fredoka Variable', weight: '300 700', file: 'fredoka', unicode: fredokaUnicode },
] as const;

/**
 * The faces of the app's words (index.html) and of Snowball's (theme/snowball.ts), at the files
 * the site's build wrote, so a page and the map share one download; none where it wrote none.
 * A browser fetches a face only for words set in it. Until Geist comes, Arial or its like stands
 * in at Geist's own width and height, so almost no line moves or wraps anew when it does.
 */
export function fontFaces(outDir: string): string {
  const assets = path.join(outDir, 'assets');
  const files = existsSync(assets) ? readdirSync(assets).sort() : [];
  const rules = FACES.flatMap(({ family, weight, file, unicode }) =>
    (['latin-ext', 'latin'] as const).flatMap((part) => {
      const built = files.find((name) => name.startsWith(`${file}-${part}-wght-normal`));
      return built === undefined
        ? []
        : [
            `@font-face{font-family:'${family}';font-display:swap;font-weight:${weight};src:url(/assets/${built}) format('woff2');unicode-range:${unicode[part]}}\n`,
          ];
    }),
  );
  return rules.join('');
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
    season: liveJson(liveDir, 'live/season.json'),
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

/** The builder, loaded from its source under `root` (the web folder). */
async function loadBuilder(root: string): Promise<PagesBuilder> {
  hookSiteImports();
  const url = pathToFileURL(path.join(root, 'src', 'pages', 'build.ts')).href;
  return (await import(url)) as PagesBuilder;
}

/** Writes the pages `job` asks for, the theme's script and the style sheet last; the counts for the build's log. */
async function writePages(job: PagesJob): Promise<object> {
  const builder = await loadBuilder(job.root);
  const css = `${fontFaces(job.outDir)}${builder.PAGE_CSS}`;
  const read = pagesInputs(job.dataDir, job.staged, job.liveDir, new Date(job.builtAt), css);
  const inputs = job.live === undefined ? read : { ...read, live: job.live };
  const write = pagesWriter(job.outDir);
  const summary = builder.buildPages(inputs, (file, text) => {
    write(file, file.endsWith('/index.html') ? builder.compact(text) : text);
  });
  write('pages/theme.js', builder.themeScript());
  write(inputs.css.slice(1), css);
  return summary;
}

// Run by the build as a process of its own (tools/school-pages.ts runWriter): the job is its one
// argument, and the reply goes back over the channel the build opened for it.
if (import.meta.main) {
  let reply: PagesReply;
  try {
    reply = { summary: await writePages(JSON.parse(process.argv[2] ?? '') as PagesJob) };
  } catch (error) {
    reply = { error: error instanceof Error ? (error.stack ?? error.message) : String(error) };
    process.exitCode = 1;
  }
  process.send?.(reply);
}

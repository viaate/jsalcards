/**
 * The school pages (docs/school-pages.md): on the open site, one plain HTML page for each school
 * on the map, each district, each state and each state's private schools, the list of states
 * at /schools/, and /about/, which says what the site is, with the plain-text lists by name and by
 * NCES id, the sitemaps, robots.txt, /llms.txt and the site's 404.html (src/pages/build.ts makes
 * them). They are written in the same build as the site, after it, from the directory staged in
 * public/data/ (npm run stage) and the live files fetched just before it (scripts/fetch-live.mjs, into
 * .live/, or the folder SNOWLIGHT_PAGES_LIVE names): closings, predictions and the standing file
 * the predictions file names, which the school panel reads for its why.
 *
 * Nothing is written while the site is locked (siteOpen): with the waitlist on, with the code
 * screen in index.html, under any base path but "/", or in a build that ships no directory. The
 * build then keeps public/robots.txt as it is and writes no page, list, sitemap, llms.txt or
 * 404.html.
 *
 * The pages live under about/, schools/, districts/, sitemaps/ and pages/ (their style sheet),
 * away from assets/: the service worker precaches none of them, and answers a visit to a school's
 * address with the site's own page for it whenever there is a network (src/pwa/config.ts).
 *
 * The pages are made with the school panel's own modules (src/data/school-day.ts and the rest),
 * by the pages' writer (tools/school-pages-writer.ts): a Node process of its own, which loads them
 * from their source, apart from whatever process runs the build (an e2e worker, say).
 *
 * Each school's and each district's page names one script (tools/page-takeover.ts), which brings
 * the live map in on the page itself, for every visitor alike. In a build that names a live root
 * (VITE_SNOWLIGHT_LIVE_ROOT, and its second root), that script asks for the live refresh
 * (src/pages/live.ts) where the map does not come: a small script of its own, bundled here into
 * pages/<hash>.js with the roots and the directory's stamp, which works a school page's status and
 * chance out again from the live files, and beside it a smaller one that reads the page's own newer
 * copy (src/pages/renew.ts). The map's scripts, its first script among them, are untouched.
 */
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { build } from 'vite';
import type { Plugin, ResolvedConfig, UserConfig } from 'vite';

import { ONE_ADDRESS_STATES, addressWord } from '../src/one-address.ts';
import type { AddressStates } from '../src/one-address.ts';
import { plainPath } from '../src/data/paths.ts';
import { checkedLiveFallback, checkedLiveRoot } from '../src/pwa/config.ts';
import type { DirectoryStamp } from '../src/types/generated/index.ts';
import { listDataFiles, stampOf } from './data-files.ts';
import { openApiOn } from './developers-page.ts';
import type { FrontWords } from './front-answer.ts';
import { takeoverScripts } from './page-takeover.ts';
import type { PageScript } from './page-takeover.ts';
import type { PagesJob, PagesReply } from './school-pages-writer.ts';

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
  'about',
  'snow-day-chance',
  'schools',
  'districts',
  'sitemaps',
  'pages',
  'sitemap.xml',
  'llms.txt',
  '404.html',
];

/** The details index's plain name (src/data/details-format.ts DETAILS_INDEX_PATH). */
const DETAILS_INDEX = 'schools/details/index.json';
const META = 'schools/meta.json';
const POINTS = 'schools/points.bin';

/** The staged directory's files under data/, by their published names. */
export interface StagedFiles {
  readonly meta: string;
  readonly detailsIndex: string;
  /** Where each school is, for the pages' "Near here"; a folder without it gives pages without one. */
  readonly points?: string;
}

export function stagedFiles(dataDir: string): StagedFiles | null {
  const files = listDataFiles(dataDir);
  const meta = files.find((file) => plainPath(file) === META);
  const detailsIndex = files.find((file) => plainPath(file) === DETAILS_INDEX);
  if (meta === undefined || detailsIndex === undefined) return null;
  const points = files.find((file) => plainPath(file) === POINTS);
  return { meta, detailsIndex, ...(points === undefined ? {} : { points }) };
}

/** The live roots a build names, first one first (src/pwa/config.ts checks them). */
export function liveRoots(env: Readonly<Record<string, unknown>> | undefined): string[] {
  return [checkedLiveRoot(env), checkedLiveFallback(env)].filter(
    (root): root is string => root !== null,
  );
}

/** A script of the pages' own, bundled apart from the site's (src/pages/`entry`): its address and its text. */
async function pageScript(
  root: string,
  entry: string,
  define: Readonly<Record<string, string>>,
): Promise<PageScript> {
  const result = await build({
    configFile: false,
    root,
    logLevel: 'silent',
    publicDir: false,
    define: { ...define },
    build: {
      write: false,
      emptyOutDir: false,
      minify: true,
      sourcemap: false,
      target: 'es2022',
      // The page's modules are pure: what the script does not use is left out whole, which
      // takes the live refresh from 28 kB gzipped to about half (the e2e runs the script built so).
      rollupOptions: { treeshake: { moduleSideEffects: false } },
      lib: {
        entry: path.join(root, 'src', 'pages', entry),
        formats: ['iife'],
        name: 'snowlightPage',
      },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as { output?: unknown[] }[];
  for (const out of outputs) {
    for (const item of out.output ?? []) {
      const chunk = item as { type?: string; code?: string };
      if (chunk.type === 'chunk' && typeof chunk.code === 'string') {
        const code = `${chunk.code.trim()}\n`;
        const hash = createHash('sha256').update(code).digest('hex').slice(0, 6);
        return { path: `/pages/${hash}.js`, code };
      }
    }
  }
  throw new Error(`school pages: bundling src/pages/${entry} gave no script`);
}

/** The live refresh (src/pages/live.ts) with its settings. */
export function liveScript(
  root: string,
  settings: { readonly roots: readonly string[]; readonly stamp: DirectoryStamp },
): Promise<PageScript> {
  return pageScript(root, 'live-entry.ts', { __PAGES_LIVE__: JSON.stringify(settings) });
}

/** What reads a page's own newer copy (src/pages/renew.ts). */
export function renewScript(root: string): Promise<PageScript> {
  return pageScript(root, 'renew-entry.ts', {});
}

/**
 * Writes the pages in a Node process of its own (tools/school-pages-writer.ts says why); the
 * counts it sends back, for the build's log, and the front page's words.
 */
function runWriter(job: PagesJob): Promise<Exclude<PagesReply, { readonly error: string }>> {
  return new Promise((resolve, reject) => {
    const child = fork(
      path.join(job.root, 'tools', 'school-pages-writer.ts'),
      [JSON.stringify(job)],
      {
        // Node's own loader alone: none of this process's flags, and none of its loader hooks.
        execArgv: [],
        stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
      },
    );
    let reply: PagesReply | null = null;
    child.on('message', (message) => {
      reply = message as PagesReply;
    });
    child.once('error', reject);
    // After the channel closes, so every message it carried has come.
    child.once('close', (code, signal) => {
      if (reply === null) {
        reject(
          new Error(
            `school pages: the writer stopped (${String(code ?? signal)}) and said nothing`,
          ),
        );
      } else if ('error' in reply) {
        reject(new Error(`school pages: ${reply.error}`));
      } else {
        resolve(reply);
      }
    });
  });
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
  /** What the last build saw of each page (tools/school-pages-writer.ts); default `<root>/.pages`. */
  readonly seenDir?: string;
  /** The page whose code screen locks the site; default `<root>/index.html`. */
  readonly indexFile?: string;
  /** The most bytes the whole site may hold (tools/school-pages-writer.ts SITE_BYTES_MOST). */
  readonly mostBytes?: number;
  /** Whether /about/ and the sitemap name the page for developers; default: when the API is on. */
  readonly developers?: boolean;
  /** The states whose schools and districts have one address; default src/one-address.ts's list. */
  readonly addresses?: AddressStates;
  /** Takes the front page's answer, for tools/front-answer.ts to put in once the worker is made. */
  readonly front?: FrontWords;
}

/** The Vite plugin, placed after dataFiles and schoolNames. */
export function schoolPages(options: SchoolPagesOptions): Plugin {
  let config: ResolvedConfig | null = null;
  const indexFile = options.indexFile ?? path.join(options.root, 'index.html');
  const isOpen = (base: string, staged: boolean): boolean =>
    siteOpen({
      waitlistOff: options.waitlistOff,
      // With no index.html to read, the site is taken to be locked.
      indexHtml: existsSync(indexFile) ? readFileSync(indexFile, 'utf8') : 'lock-form',
      base,
      ship: options.ship,
      staged,
    });
  const addresses = options.addresses ?? ONE_ADDRESS_STATES;
  return {
    name: 'snowlight:school-pages',
    apply: 'build',
    // The map's own code is told in which states a page is the one address, which it then shows and
    // gives (src/state/url-store.ts): none in a build without pages.
    config(user: UserConfig) {
      const publicDir = user.publicDir === false ? null : (user.publicDir ?? 'public');
      const staged =
        publicDir !== null &&
        stagedFiles(path.resolve(user.root ?? options.root, publicDir, 'data')) !== null;
      return {
        define: {
          __ONE_ADDRESS__: JSON.stringify(
            isOpen(user.base ?? '/', staged) ? addressWord(addresses) : '',
          ),
        },
      };
    },
    configResolved(resolved) {
      config = resolved;
    },
    closeBundle: {
      sequential: true,
      async handler() {
        if (config?.build.ssr !== false) return;
        const dataDir = config.publicDir === '' ? '' : path.join(config.publicDir, 'data');
        const staged = dataDir === '' ? null : stagedFiles(dataDir);
        if (staged === null || !isOpen(config.base, true)) return;
        const outDir = path.resolve(config.root, config.build.outDir);
        const job: PagesJob = {
          root: options.root,
          dataDir,
          staged,
          liveDir: options.liveDir ?? path.join(options.root, '.live'),
          builtAt: new Date().toISOString(),
          developers: options.developers ?? openApiOn(),
          addresses,
          outDir,
          seenDir: options.seenDir ?? path.join(options.root, '.pages'),
          ...(options.mostBytes === undefined ? {} : { mostBytes: options.mostBytes }),
        };
        // The live refresh, in a build that names a live root.
        const roots = liveRoots(config.env as Readonly<Record<string, unknown>> | undefined);
        const stamp = stampOf(
          JSON.parse(readFileSync(path.join(dataDir, staged.meta), 'utf8')) as unknown,
        );
        const put = (script: PageScript): string => {
          const target = path.join(outDir, script.path.slice(1));
          mkdirSync(path.dirname(target), { recursive: true });
          writeFileSync(target, script.code);
          return script.path;
        };
        const live =
          roots.length > 0 && stamp !== null
            ? put(await liveScript(options.root, { roots, stamp }))
            : null;
        // The live map, where a page is the one address, in a build that has the front page (a
        // test may build a part of the site).
        const page = path.join(outDir, 'index.html');
        let map: string | null = null;
        if (addresses.length > 0 && existsSync(page)) {
          const { first, rest } = await takeoverScripts({
            root: options.root,
            html: readFileSync(page, 'utf8'),
            read: (address) => readFileSync(path.join(outDir, address.slice(1)), 'utf8'),
            live,
            renew: live === null ? null : put(await renewScript(options.root)),
          });
          put(rest);
          map = put(first);
        }
        const { summary, front } = await runWriter({
          ...job,
          ...(live === null ? {} : { live }),
          ...(map === null ? {} : { map }),
        });
        if (options.front !== undefined) options.front.markup = front;
        config.logger.info(`school pages: ${JSON.stringify(summary)}`);
      },
    },
  };
}

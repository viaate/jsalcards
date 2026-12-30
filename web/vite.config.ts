import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defaultClientConditions, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

import { copy } from './src/copy.ts';
import { frontLinksCopy } from './src/copy-front-links.ts';
import { waitlistCopy } from './src/copy-waitlist.ts';
import { DATA_DIR, pwaHead, pwaOptions } from './src/pwa/config.ts';
import { compileHints } from './tools/compile-hints.ts';
import { dataFiles } from './tools/data-files.ts';
import { htmlCopy, pageCopy } from './tools/html-copy.ts';
import {
  copyFormatUrl,
  lateModuleFiles,
  maplibreUrl,
  preloadsFor,
  unpreloadedImports,
  urlStoreUrl,
} from './tools/chunk-url.ts';
import { accounts } from './tools/accounts.ts';
import { pushWorker } from './tools/push-worker.ts';
import { usMask } from './tools/us-mask.ts';
import { schoolNames } from './tools/school-names.ts';
import { carriesUnreleased, themes } from './tools/themes.ts';
import { frontAnswer } from './tools/front-answer.ts';
import { getRedirect, getRedirectSwitch } from './tools/get-redirect.ts';
import { pageComments } from './tools/page-comments.ts';
import { privateStates } from './tools/private-states.ts';
import { waitlist, waitlistPost, waitlistSettings } from './tools/waitlist.ts';
import { legalPages } from './tools/legal-pages.ts';
import { findFiles } from './tools/find-files.ts';
import { flightsSwitch } from './tools/flights-switch.ts';
import { openFiles } from './tools/open-files.ts';
import { opener } from './tools/opener.ts';
import { dayAfterHigh, dayAfterLent } from './tools/day-after-switch.ts';
import { coldMorningServed } from './tools/cold-morning-switch.ts';
import { daysOffServed } from './tools/days-off-switch.ts';
import { schoolPages } from './tools/school-pages.ts';

const isVitest = process.env.VITEST !== undefined;
/**
 * The chunks the browser compiles whole as it downloads them (tools/compile-hints.ts): the shell,
 * and the map's code and MapLibre's, which run all at once as the map starts.
 */
const EAGER_CHUNKS: ReadonlySet<string> = new Set([
  'index',
  'basemap',
  'maplibre',
  'maplibre-shared',
]);
/**
 * Every built file's content hash, in characters: seven, not eight, the least the bundler takes for
 * this many chunks. The first script lists some 60 of the names, so the eighth
 * character costs it some 80 B gzipped, and its size on the wire decides Schools' first paint
 * (perf/lighthouse.mjs, the first script's gzip budget).
 */
const HASH = '[hash:7]';
/** The panel's frame (src/ui/PanelShell.svelte) and Schools' chart, which go in one chunk. */
const PANEL_SHELL =
  /[\\/]src[\\/](?:ui[\\/](?:PanelShell\.svelte|sheet\.ts|ChanceChart\.svelte|chart-labels\.ts)|app[\\/]chart-shown\.ts)/;
/** The module that holds every theme's palette (src/theme/themes.ts). */
const THEME_PALETTES = /[\\/]src[\\/]theme[\\/]themes\.ts$/;
/**
 * The build ships the data staged in public/data/ (npm run stage), if any.
 * SNOWLIGHT_DATA=none builds without it, whatever is staged.
 */
const shipData = process.env.SNOWLIGHT_DATA !== 'none';

export default defineConfig(({ mode }) => {
  /**
   * The waitlist (tools/waitlist.ts): on when VITE_WAITLIST_KIT_FORM names a Kit form, from the
   * environment or a .env file. Unset, the build is the site as it was.
   */
  const waitlistOn = waitlistSettings(loadEnv(mode, import.meta.dirname, 'VITE_WAITLIST_'));
  /** The unreleased themes this build may show, by name (tools/themes.ts). */
  const themesPreview = loadEnv(mode, import.meta.dirname, 'VITE_THEMES_').VITE_THEMES_PREVIEW;
  /** The front page's answer, from the school pages' build to the last plugin (tools/front-answer.ts). */
  const front = { markup: '' };
  return {
    // A build that may show no unreleased theme carries none in its scripts (src/theme/themes.ts);
    // the tests carry every theme.
    define: isVitest
      ? {}
      : {
          __UNRELEASED_THEMES__: JSON.stringify(carriesUnreleased(themesPreview)),
          // Whether this build shows Flights (tools/flights-switch.ts; src/modes/registry.ts).
          __FLIGHTS__: JSON.stringify(
            flightsSwitch(loadEnv(mode, import.meta.dirname, 'VITE_FLIGHTS')) === 'on',
          ),
          // Whether the forecast uses a storm over the days off, for the page How Snowlight guesses
          // (tools/days-off-switch.ts; src/copy-how.ts).
          __DAYS_OFF__: JSON.stringify(daysOffServed()),
          // Whether the forecast starts a very cold morning with no cold warning out higher, for the
          // same page (tools/cold-morning-switch.ts; src/copy-how.ts).
          __COLD_MORNING__: JSON.stringify(coldMorningServed()),
          // What the day after a closing starts at, the chance of its forecast high or Missouri's
          // number, for the same page and the school panel (tools/day-after-switch.ts; src/copy-how.ts,
          // src/app/steps.ts).
          __DAY_AFTER_LENT__: JSON.stringify(dayAfterLent()),
          // Which states start at which chance by that high, for the page alone.
          __DAY_AFTER_HIGH__: JSON.stringify(dayAfterHigh()),
        },
    // One static page and no client-side routes: unknown paths 404, as on GitHub Pages.
    appType: 'mpa',
    plugins: [
      svelte(),
      // The iPhone redirect to the getsnowlight landing, first in the head (tools/get-redirect.ts).
      getRedirect(getRedirectSwitch(loadEnv(mode, import.meta.dirname, 'VITE_GET_'))),
      // In a build with an accounts API, the strip keeps the account control's room (tools/accounts.ts).
      accounts(loadEnv(mode, import.meta.dirname, 'VITE_API_')),
      // Before htmlCopy: keeps index.html's blocks for the waitlist or for the code screen.
      waitlist(waitlistOn, import.meta.dirname),
      htmlCopy(pageCopy(copy, waitlistCopy, undefined, frontLinksCopy)),
      // The themes this build may show, written into index.html (tools/themes.ts): never one
      // waiting for the owner's approval, unless VITE_THEMES_PREVIEW names it.
      themes(themesPreview),
      waitlistPost(waitlistOn, import.meta.dirname),
      // Without the waitlist (the site since go-live): privacy.html and terms.html, each sending
      // to the map's own page for it, so an older link still answers (tools/legal-pages.ts).
      legalPages(waitlistOn === null),
      // Lists the data files staged in public/data/, so the page asks only for files that exist.
      dataFiles(DATA_DIR, { ship: shipData }),
      // The small files a link to one school or district opens from (tools/open-files.ts), and the
      // line in the page's head that asks for them first (tools/opener.ts).
      openFiles(DATA_DIR, { ship: shipData }),
      opener(waitlistOn === null),
      // Every school and district by the words of its name, for the Worker's search (docs/ask.md).
      findFiles(DATA_DIR, { ship: shipData && waitlistOn === null }),
      // Names the staged directory says to show another way: cut off by NCES, or only generic words.
      schoolNames(DATA_DIR, { ship: shipData }),
      // The state of each private school, which its id does not say, for the front page's words.
      privateStates(DATA_DIR, { ship: shipData }),
      // On the open site, a page for each school, district and state, with the sitemaps,
      // robots.txt and llms.txt; nothing while the site is locked (tools/school-pages.ts).
      schoolPages({
        front,
        waitlistOff: waitlistOn === null,
        ship: shipData,
        root: import.meta.dirname,
        ...(process.env.SNOWLIGHT_PAGES_LIVE === undefined
          ? {}
          : {
              liveDir: process.env.SNOWLIGHT_PAGES_LIVE,
              // A build with live files of its own keeps its record with them.
              seenDir: `${process.env.SNOWLIGHT_PAGES_LIVE}/.pages`,
            }),
      }),
      // Where MapLibre's page module is built to, for the map to ask for it ahead of running it.
      maplibreUrl(),
      // Where the address store is built to, for a page to ask for it again after a failed download.
      urlStoreUrl(),
      // Where the formatters are built to, for the page to fetch them, again after a failed download.
      copyFormatUrl(),
      // The files of the app's code and each panel's, fetched before each is imported, again after
      // a failed download (src/app/late-code.ts).
      lateModuleFiles(),
      // Names of files that are no part of every visitor's first script: those of the admin's own
      // view, and those the map's own code asks for before these two (src/map/basemap/load.ts).
      isVitest
        ? []
        : unpreloadedImports(
            'src/admin/AdminView.svelte',
            'src/map/basemap/street-tiles.ts',
            'src/map/basemap/maplibre.ts',
          ),
      // The US mask under a name that never changes too, for a page from an older build, and the
      // tiles wholly inside the US, which need no mask.
      usMask(),
      // The code the page runs as it starts, compiled as it downloads, off the main thread.
      compileHints(EAGER_CHUNKS),
      // Service worker and manifest links; the page registers the worker after load (src/pwa).
      // The notifications' part of the worker, written beside it (tools/push-worker.ts).
      isVitest ? [] : [VitePWA(pwaOptions()), pwaHead(), pushWorker(import.meta.dirname)],
      // The built page without what is there for its readers alone (tools/page-comments.ts).
      pageComments(),
      // Last, after the worker is written: today's answer, in words, into the front page.
      frontAnswer(front),
    ],
    // Component tests mount into jsdom, so they need Svelte's browser build.
    resolve: isVitest ? { conditions: ['browser', ...defaultClientConditions] } : {},
    build: {
      target: 'es2022',
      sourcemap: true,
      // Every browser the app supports preloads modules itself; the polyfill would watch every
      // change to the page for as long as it is open. A module whose files the page fetches before
      // it imports it (src/app/late-code.ts) keeps its preloads, so its chunks are asked for at once
      // rather than one level of imports at a time; a few have none (preloadsFor).
      modulePreload: { polyfill: false, resolveDependencies: preloadsFor },
      rollupOptions: {
        output: {
          // The themes' palettes (src/theme/themes.ts) load with the shop alone (src/theme/shop.ts),
          // from a folder the service worker does not precache (src/pwa/config.ts takes
          // assets/*.js only), as Snowball's style sheet does: a device that never opens the shop
          // never downloads them (src/theme/tests/build.test.ts).
          chunkFileNames: (chunk) =>
            chunk.moduleIds.some((id) => THEME_PALETTES.test(id))
              ? `assets/themes/[name]-${HASH}.js`
              : `assets/[name]-${HASH}.js`,
          entryFileNames: `assets/[name]-${HASH}.js`,
          assetFileNames: `assets/[name]-${HASH}[extname]`,
          // Schools' chart goes with the panel's frame, as it did before the other modes came
          // (src/modes/): their panels take the frame alone, and without this group the chart
          // would move out to a chunk of its own, one name more in the first script's list. A
          // test's build of one module alone (src/search/tests/bundle.test.ts) keeps its entry's
          // exports strict, which a group that leaves out its modules' imports cannot do.
          codeSplitting: isVitest
            ? true
            : {
                groups: [
                  {
                    name: 'PanelShell',
                    includeDependenciesRecursively: false,
                    test: PANEL_SHELL,
                  },
                ],
              },
        },
      },
    },
    test: {
      environment: 'jsdom',
      // Guards against a hang, not verdicts on speed: no test's proof is one of these limits.
      testTimeout: 30_000,
      hookTimeout: 60_000,
      include: [
        'tests/**/*.test.ts',
        // Every module's own tests, where they live: state, data, app wiring, map, search, offline.
        'src/**/tests/**/*.test.ts',
      ],
    },
  };
});

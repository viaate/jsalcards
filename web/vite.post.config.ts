import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

import { copy } from './src/copy.ts';
import { DATA_DIR } from './src/pwa/config.ts';
import {
  copyFormatUrl,
  lateModuleFiles,
  maplibreUrl,
  preloadsFor,
  urlStoreUrl,
} from './tools/chunk-url.ts';
import { dataFiles } from './tools/data-files.ts';
import { htmlCopy, pageCopy } from './tools/html-copy.ts';
import { schoolNames } from './tools/school-names.ts';
import { usMask } from './tools/us-mask.ts';

/**
 * The owner's post page (post.html, src/post/), built on its own into dist/ after the site's
 * build (vite.config.ts), which it leaves as it is: the map shares no script with it, so the
 * page adds nothing to the map's own load, and the service worker never keeps it.
 */
export default defineConfig({
  appType: 'mpa',
  define: { __UNRELEASED_THEMES__: 'false', __FLIGHTS__: 'false' },
  plugins: [
    svelte(),
    htmlCopy(pageCopy(copy, undefined)),
    dataFiles(DATA_DIR),
    schoolNames(DATA_DIR),
    maplibreUrl(),
    urlStoreUrl(),
    copyFormatUrl(),
    lateModuleFiles(),
    usMask(),
  ],
  build: {
    target: 'es2022',
    // The site's own build wrote dist/, the public files with it.
    emptyOutDir: false,
    copyPublicDir: false,
    assetsDir: 'post-assets',
    modulePreload: { polyfill: false, resolveDependencies: preloadsFor },
    rollupOptions: {
      input: `${import.meta.dirname}/post.html`,
      // MapLibre's workers import the names' code too (src/map/basemap/school-tiles.ts): it stays
      // in a chunk of its own, never one with code that needs a page.
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'names',
              includeDependenciesRecursively: false,
              test: /[\\/]src[\\/](?:text[\\/]|search[\\/]states)|snowlight\/school-names/,
            },
          ],
        },
      },
    },
  },
});

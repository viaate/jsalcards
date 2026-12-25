import { resolve } from 'node:path';

import { defineConfig } from 'vite';

import { maplibreUrl } from '../tools/chunk-url.ts';
import { dataFiles } from '../tools/data-files.ts';
import { schoolNames } from '../tools/school-names.ts';
import { usMask } from '../tools/us-mask.ts';

/**
 * Builds the pages videos are drawn on (stage.ts, talk.ts) on their own, never into the site's dist/:
 * make.ts gives each run a folder of its own. It ships no data: the schools and the day's record come from make.ts.
 */
const here = import.meta.dirname;

export default defineConfig({
  // The site's own root: its build tools find their modules from there.
  root: resolve(here, '..'),
  base: '/',
  plugins: [
    dataFiles('data/', { ship: false }),
    schoolNames('data/', { ship: false }),
    maplibreUrl(),
    usMask(),
  ],
  build: {
    outDir: resolve(here, 'out/page'),
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: [resolve(here, 'index.html'), resolve(here, 'talk.html')],
      output: {
        // The map's workers import the school tiles' code (school-tiles.ts), and with it what it
        // shares with the page: that goes in a chunk without the page's own code, which would
        // fail in a worker.
        codeSplitting: {
          groups: [{ name: 'shared', test: /[\\/]src[\\/](?:text|map[\\/]basemap[\\/]ids)/ }],
        },
      },
    },
  },
});

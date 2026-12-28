import { defineConfig, loadEnv } from 'vite';

import { checkApiRoot } from './src/account/root.ts';
import { copy } from './src/copy.ts';
import { developersCopy } from './src/copy-developers.ts';
import { DATA_DIR } from './src/pwa/config.ts';
import { developersPage, openApiOn, stateFiles } from './tools/developers-page.ts';
import { htmlCopy, pageCopy } from './tools/html-copy.ts';

/**
 * The page for people whose own program asks the Snowlight API (developers.html, docs/open-api.md),
 * built on its own into dist/ after the site's build (vite.config.ts), which it leaves as it is: the
 * map shares no script with it, only /about/ and the sitemap name it (src/pages/about.ts), and the
 * service worker never keeps it. With it come the files the API answers a whole state from (tools/state-files.ts).
 *
 * While the API is switched off (api/wrangler.toml OPEN_API) this build writes nothing at all: dist/
 * stays byte for byte what it was, and /developers/ is an address with nothing at it. `--mode show`
 * builds it all the same, to look at.
 */
export default defineConfig(({ mode }) => {
  const shown = mode === 'show' || openApiOn();
  return {
    appType: 'mpa',
    plugins: [
      htmlCopy(pageCopy(copy, undefined, undefined, undefined, developersCopy)),
      developersPage({
        shown,
        apiRoot: checkApiRoot(loadEnv(mode, import.meta.dirname, 'VITE_API_').VITE_API_ROOT, false),
      }),
      stateFiles(DATA_DIR, { ship: shown && process.env.SNOWLIGHT_DATA !== 'none' }),
    ],
    build: {
      target: 'es2022',
      // The site's own build wrote dist/, the public files with it.
      emptyOutDir: false,
      copyPublicDir: false,
      assetsDir: 'developers-assets',
      assetsInlineLimit: 0,
      modulePreload: { polyfill: false },
      rollupOptions: { input: `${import.meta.dirname}/developers.html` },
    },
  };
});

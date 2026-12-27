import { defineConfig, loadEnv } from 'vite';

import { copy } from './src/copy.ts';
import { joinCopy } from './src/copy-join.ts';
import { getPageSettings } from './tools/get-page.ts';
import { htmlCopy, pageCopy } from './tools/html-copy.ts';
import { joinPage } from './tools/join-page.ts';

/**
 * The invite page (join.html, docs/accounts.md "The invite page"), built on its own into dist/ after
 * the site's build (vite.config.ts), which it leaves as it is: /join/index.html and one font. The map
 * shares no script with it, and the service worker never keeps it (src/pwa/config.ts).
 * VITE_APP_STORE_URL, once the app is out, shows the way to the App Store.
 */
export default defineConfig(({ mode }) => ({
  appType: 'mpa',
  plugins: [
    htmlCopy(pageCopy(copy, undefined, undefined, undefined, joinCopy)),
    joinPage(getPageSettings(loadEnv(mode, import.meta.dirname, 'VITE_APP_STORE_'))),
  ],
  build: {
    target: 'es2022',
    // The site's own build wrote dist/, the public files with it.
    emptyOutDir: false,
    copyPublicDir: false,
    assetsDir: 'join-assets',
    assetsInlineLimit: 0,
    rollupOptions: { input: `${import.meta.dirname}/join.html` },
  },
}));

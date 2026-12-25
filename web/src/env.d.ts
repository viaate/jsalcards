interface ImportMetaEnv {
  /**
   * The live root this build reads live/closings.json from, such as
   * "https://live.example.org/v1/" (pwa/config.ts liveRootOf); unset, the page
   * reads its own data/.
   */
  readonly VITE_SNOWLIGHT_LIVE_ROOT?: string;
  /**
   * A second live root serving the same files, on the site's own domain, such
   * as "https://status.example.org/live/v1/": read only when the first does
   * not answer (data/live-roots.ts). Unset or empty, the page reads the first
   * alone.
   */
  readonly VITE_SNOWLIGHT_LIVE_FALLBACK?: string;
  /**
   * "1" lets the live root be plain http on this machine (localhost,
   * 127.0.0.1, [::1]): set by the e2e's build alone, never the site's.
   */
  readonly VITE_SNOWLIGHT_LIVE_LOOPBACK?: string;
  /**
   * The accounts API's root, such as "https://snowlight-api.example.workers.dev"
   * (account/config.ts apiRoot); unset or empty, the page has no account controls.
   */
  readonly VITE_API_ROOT?: string;
  /** "1" lets the API root be plain http on this machine: a local test build alone. */
  readonly VITE_API_LOOPBACK?: string;
  /** "owner/repo" the site is built from, for the admin view's run list (admin/overview.ts). */
  readonly VITE_GITHUB_REPO?: string;
  /**
   * Themes built but not yet released (theme/themes.ts THEMES_UNRELEASED) that
   * this build may use, comma-separated (none waits at present): set only for the
   * owner's screenshots and the e2e's own build, never the site's.
   */
  readonly VITE_THEMES_PREVIEW?: string;
  /**
   * "on" asks for the waivers file (modes/flights/data.ts WAIVERS_PUBLISHED), which no job
   * publishes yet: set by the e2e's builds alone, never the site's.
   */
  readonly VITE_WAIVERS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  /**
   * Loads the page again after a module whose files had all come still could not be imported
   * (index.html sets it before any module runs): a browser may keep a module whose own request
   * failed failed for as long as the page is open (app/late-code.ts). Not twice in a row: not
   * within ten minutes of the last such load in the tab. Throws `error`, the import's, on.
   */
  snowlightLost: (error: unknown) => never;
}

/**
 * The one script a school's or a district's page names: small, so the page asks for all the map
 * needs as soon as it has been read, and for the rest of what brings the map in (takeover.ts) beside
 * it. tools/page-takeover.ts bundles it, and puts the opener (app/opener.ts) in the same file.
 */
export interface Start {
  /** Asks for what the panel's answer needs (app/opener.ts), before anything else. */
  readonly ask: () => void;
  /**
   * The app's first script and those it starts with (app/boot.ts), in the order it runs them: asked
   * for now, ahead of the panel's, and run once the map's page is put together.
   */
  readonly app: readonly string[];
  /** The file that puts it together (takeover.ts). */
  readonly rest: string;
  /** The live refresh's address (live.ts), in a build that names a live root. */
  readonly live: string | null;
  /** The address of what reads the page's own newer copy (renew.ts), in such a build too. */
  readonly renew: string | null;
}

/**
 * The scripts that keep the page's text up where the map does not come: a school's status and its
 * chance from the live files, and all that is posted on any page from the page's own address.
 */
export function keepers({ live, renew }: Pick<Start, 'live' | 'renew'>): readonly string[] {
  const school = document.querySelector('[data-live]') !== null;
  return [school ? live : null, renew].filter((file) => file !== null);
}

/** How long a page with no map waits before it reads the live files, with nobody stirring, in ms. */
const STILL_MS = 8000;

/**
 * Whether the map has been open here before: its service worker (pwa/config.ts) answers for this
 * page then, and for the map's files, which it keeps. No search engine's reader has one.
 */
export function beenHere(): boolean {
  const { serviceWorker } = navigator as { serviceWorker?: ServiceWorkerContainer };
  return (serviceWorker?.controller ?? null) !== null;
}

/**
 * Whether the map can draw here at all, as it draws everywhere: with WebGL 2. Asked before the map's
 * files are, so a reader that cannot show the map (a search engine's, most of all) is sent none of
 * them.
 */
function draws(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

export function startPage({ ask, app, rest, ...keep }: Start): void {
  const { head } = document;
  const add = (src: string): HTMLScriptElement => {
    const script = document.createElement('script');
    script.src = src;
    // Before the rest of what is asked for here: the app starts once it is in.
    script.fetchPriority = 'high';
    head.append(script);
    return script;
  };
  // A page is Schools' alone, whatever mode a link made by hand names (modes/registry.ts).
  if (/[?&]mode=/u.test(location.search)) history.replaceState(null, '', location.pathname);
  const [first, ...next] = app;
  const preload = (file: string): void => {
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.crossOrigin = '';
    link.href = file;
    head.append(link);
  };
  const askApp = (): void => {
    next.forEach(preload);
    ask();
  };
  // The test takes a phone some 50 ms. Whoever has the map's files from before has them asked for
  // first: they come meanwhile.
  const early = beenHere();
  if (early) {
    if (first !== undefined) preload(first);
    askApp();
  }
  if (!draws()) {
    // The page is what there is: what it says of the day is kept up for whoever stays with it.
    if (keep.renew === null) return;
    const signs = ['scroll', 'pointermove', 'touchstart', 'keydown'];
    const refresh = (): void => {
      clearTimeout(still);
      for (const sign of signs) removeEventListener(sign, refresh);
      keepers(keep).forEach(add);
    };
    const still = setTimeout(refresh, STILL_MS);
    for (const sign of signs) addEventListener(sign, refresh, { passive: true });
    return;
  }
  if (!early && first !== undefined) preload(first);
  // Without it the text stays, and what it says of the day is kept up.
  add(rest).onerror = () => {
    keepers(keep).forEach(add);
  };
  if (!early) askApp();
}

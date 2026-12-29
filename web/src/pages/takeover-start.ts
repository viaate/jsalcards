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
}

export function startPage({ ask, app, rest, live }: Start): void {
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
  const draws = 'WebGL2RenderingContext' in window;
  const [first, ...next] = draws ? app : [];
  const preload = (file: string): void => {
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.crossOrigin = '';
    link.href = file;
    head.append(link);
  };
  if (first !== undefined) preload(first);
  // Without it the text stays, and its status is kept up.
  add(rest).onerror = () => {
    if (live !== null) add(live);
  };
  next.forEach(preload);
  if (draws) ask();
}

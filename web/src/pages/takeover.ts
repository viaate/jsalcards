/**
 * How the live map opens on a school's or a district's own page (docs/school-pages.md "The map on
 * the page"): in place, for every visitor alike. The page is served as plain text, the same bytes
 * for a person, a search engine and an AI tool. The one script it names (takeover-start.ts) asks for
 * the map's files and for this one, bundled by tools/page-takeover.ts with what the front page's HTML
 * brings (its head, its styles, its shell and its small scripts), so the 136,000 pages carry none of
 * that.
 *
 * - The text is what shows first, and it goes on showing, in good order, while the map's page is put
 *   together unseen behind it.
 * - Once the panel of what the page is about shows its answer, the two change places in one step:
 *   the page is the live map with that panel open, as a link to it has always opened, at the same
 *   address. What the page said goes into the panel, at its foot, under "Text version".
 * - Where the map cannot come (no scripts, no WebGL, a file of the map that does not load), the text
 *   stays as it is, and the live refresh (live.ts) keeps its status and its chance up.
 *
 * Nothing here asks what the visitor is, by name or otherwise.
 */
import type { ServedPage } from '../app/page-link';
import { pagePlace } from '../state/page-path';

/** What the front page's HTML brings, as tools/page-takeover.ts reads it out of the built page. */
export interface Front {
  /** What its root element carries besides its language (data-accounts). */
  readonly attributes: readonly (readonly [string, string])[];
  readonly viewport: string;
  /** Its head's own links, styles, metas and data, without what names or describes the page. */
  readonly head: string;
  readonly body: string;
  readonly title: string;
  readonly description: string;
  /** The app's first script. */
  readonly app: string;
}

export interface Takeover {
  readonly front: Front;
  /** The front page's own small scripts, in its order: the theme kept, the mode, a lost script. */
  readonly scripts: readonly (() => void)[];
  /** The live refresh's address, in a build that names a live root. */
  readonly live: string | null;
}

/** The front page's body styles, held off the page while its text shows; the map's page, unseen. */
const COVER = [
  'html{height:auto!important;background:#000!important}',
  'body{height:auto!important;overflow:visible!important;font-variant-numeric:normal!important;-webkit-font-smoothing:auto!important}',
  '#app{position:relative;z-index:-1;opacity:0;pointer-events:none;font:16px/normal var(--font-sans);font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased;overflow-wrap:normal;color:var(--text-1)}',
] as const;

/** How long the text waits for the map before its own status is kept up as well, in milliseconds. */
const SLOW_MS = 20_000;

/** Whether the map can draw here at all, as it draws everywhere: with WebGL 2. */
function draws(doc: Document): boolean {
  try {
    const gl = doc.createElement('canvas').getContext('webgl2');
    if (gl === null) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** A selector of the pages' style sheet, held to the page's own text and off the map's page. */
export function textOnly(selector: string): string {
  if (/^(?:\*|:root|html|body)/u.test(selector)) return selector;
  return `:root body>${selector},body>:not([data-front]) ${selector}`;
}

/** Holds the pages' style sheet to the page's text: its rules name elements, as any page's might. */
function holdSheet(rules: CSSRuleList): void {
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule) {
      rule.selectorText = rule.selectorText.split(/,\s*/u).map(textOnly).join(',');
    } else if (rule instanceof CSSMediaRule) holdSheet(rule.cssRules);
  }
}

export function takeOver(parts: Takeover): void {
  const { front } = parts;
  const place = pagePlace(location.pathname);
  const root = document.documentElement;
  const { body, head } = document;
  if (place === null) return;

  let refreshed = false;
  const refresh = (): void => {
    if (refreshed || parts.live === null || document.querySelector('[data-live]') === null) return;
    refreshed = true;
    const script = document.createElement('script');
    script.src = parts.live;
    head.append(script);
  };
  if (!draws(document)) {
    refresh();
    return;
  }

  // The page's text: all the page holds but its first line, the site's name, which the map has.
  const said = [...body.children];
  const sheet = document.querySelector<HTMLLinkElement>('link[rel=stylesheet]');
  const viewport = document.querySelector('meta[name=viewport]');
  const description = document.querySelector('meta[name=description]');
  const text = document.createElement('div');
  const served: ServedPage = {
    path: location.pathname,
    title: document.title,
    description: description?.getAttribute('content') ?? '',
    front: { title: front.title, description: front.description },
    text,
    refresh,
  };
  window.snowlightPage = served;

  for (const [name, value] of front.attributes) root.setAttribute(name, value);
  try {
    if (sheet?.sheet) holdSheet(sheet.sheet.cssRules);
  } catch {
    // The sheet did not load: the text has the browser's own look, and so does nothing else.
  }
  const added = document.createElement('template');
  added.innerHTML = front.head;
  const inHead = [...added.content.childNodes];
  // Before the page's own sheet, which has the last word on the page's body until the change.
  if (sheet === null) head.append(added.content);
  else sheet.before(added.content);
  const cover = document.createElement('style');
  head.append(cover);
  for (const rule of COVER) cover.sheet?.insertRule(rule);
  added.innerHTML = front.body;
  const app = added.content.querySelector<HTMLElement>('#app');
  if (app === null) throw new Error('Snowlight: no #app in the front page');
  for (const child of added.content.children) child.setAttribute('data-front', '');
  // Out of reach of the keyboard, a tap and a screen reader until it shows.
  app.inert = true;
  body.append(added.content);
  for (const script of parts.scripts) script();

  let settled = false;
  /** The map does not come: the text stays, as it was, and nothing of the map's page with it. */
  const stay = (): void => {
    if (settled) return;
    settled = true;
    watch.disconnect();
    app.remove();
    cover.remove();
    for (const node of inHead) node.parentNode?.removeChild(node);
    refresh();
  };

  const change = (): void => {
    settled = true;
    watch.disconnect();
    const holder = document.createElement('div');
    for (const element of said) {
      if (element.tagName === 'HEADER' || element.tagName === 'SCRIPT') {
        element.remove();
      } else if (element.tagName === 'MAIN') {
        // The map's page has a main part of its own.
        const { live } = (element as HTMLElement).dataset;
        if (live !== undefined) holder.dataset.live = live;
        holder.append(...element.childNodes);
        element.replaceWith(holder);
        text.append(holder);
      } else text.append(element);
    }
    sheet?.remove();
    viewport?.setAttribute('content', front.viewport);
    cover.remove();
    app.inert = false;
    app.removeAttribute('data-front');
    scrollTo(0, 0);
  };

  /** Whether the map's page can show: the panel says its answer, or what was open is closed. */
  let answered = false;
  const ready = (): boolean => {
    if (app.querySelector('main:not([data-static-shell])') === null) return false;
    // A kept theme's own style sheet, on its way (index.html).
    const theme = document.querySelector<HTMLLinkElement>('link#sl-theme');
    if (theme !== null && theme.sheet === null) return false;
    if (pagePlace(location.pathname) === null) return true;
    const panel = app.querySelector('aside.detail:not(.is-loading)');
    return panel !== null && (answered || panel.getAttribute('aria-busy') !== 'true');
  };
  const look = (): void => {
    if (!settled && ready()) change();
  };
  const watch = new MutationObserver(look);
  watch.observe(app, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'aria-busy'],
  });
  addEventListener('load', look, true);

  // A script of the map's that is lost (index.html): with the text still up there is a page to
  // read, so nothing is loaded again for it, unless this is the page of an older build, whose files
  // are gone: the page as the site has it now then names its own.
  const own =
    document.querySelector<HTMLScriptElement>('script[src^="/assets/p/"]')?.getAttribute('src') ??
    null;
  const lost = window.snowlightLost;
  window.snowlightLost = (error?: unknown): never => {
    if (settled && app.isConnected) return lost(error);
    stay();
    void fetch(location.href, { cache: 'no-cache' })
      .then((response) => (response.ok ? response.text() : ''))
      .then((html) => {
        // Not twice in a row, as index.html counts it.
        if (own !== null && html !== '' && !html.includes(own)) lost(error);
      })
      .catch(() => undefined);
    throw error;
  };

  setTimeout(() => {
    if (!settled) refresh();
  }, SLOW_MS);
  void Promise.resolve(window.snowlightOpener).then(() => {
    void window.snowlightOpen?.answered.then(() => {
      answered = true;
      look();
    });
  });
  const script = document.createElement('script');
  script.type = 'module';
  script.crossOrigin = '';
  script.src = front.app;
  head.append(script);
}

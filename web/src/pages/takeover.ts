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
 *   address. The panel says the status and the chance in words, from the live files, and the place's
 *   name, its facts and its schools; what else the page said stays with it as plain text, at the
 *   panel's foot, for whoever reads on. Where those files cannot be read, the page's own dated lines
 *   stand in the panel until they can (app/page-day.ts).
 * - It is so for everybody, whoever has the map's files from a visit before too: the text has said the
 *   day before the panel can, and a map with an empty panel in between would take the answer away.
 * - Where the map cannot come (no scripts, no WebGL, a file of the map that does not load), the text
 *   stays as it is, and the live refresh (live.ts, renew.ts) keeps what it says of the day up.
 *
 * Nothing here asks what the visitor is, by name or otherwise.
 */
import type { ServedPage } from '../app/page-link';
import { pagePlace } from '../state/page-path';
import { keepers } from './takeover-start';

/** What the front page's HTML brings, as tools/page-takeover.ts reads it out of the built page. */
export interface Front {
  /** What its root element carries besides its language (data-accounts). */
  readonly attributes: readonly (readonly [string, string])[];
  readonly viewport: string;
  /** Its head's own links, styles, metas and data, without what names or describes the page. */
  readonly head: string;
  readonly body: string;
  /** The map in words (#words), as it stands where scripts run. */
  readonly words: string;
  readonly title: string;
  readonly description: string;
  /** The app's first script. */
  readonly app: string;
}

export interface Takeover {
  readonly front: Front;
  /** The front page's own small scripts, in its order: the theme kept, the mode, a lost script. */
  readonly scripts: readonly (() => void)[];
  /** The addresses of what keeps the text up without the map (takeover-start.ts), or null. */
  readonly live: string | null;
  readonly renew: string | null;
}

/** The front page's body styles, held off the page while its text shows; the map's page, unseen. */
const COVER = [
  'html{height:auto!important;background:#000!important}',
  'body{height:auto!important;overflow:visible!important;font-variant-numeric:normal!important;-webkit-font-smoothing:auto!important}',
  '#app{position:relative;z-index:-1;opacity:0;pointer-events:none;font:16px/normal var(--font-sans);font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased;overflow-wrap:normal;color:var(--text-1)}',
] as const;

/** How long the text waits for the map before its own status is kept up as well, in milliseconds. */
const SLOW_MS = 20_000;

/** A selector of the pages' style sheet, held to the page's own text and off the map's page. */
export function textOnly(selector: string): string {
  if (/^(?:\*|:root|html|body)/u.test(selector)) return selector;
  return `:root body>${selector},body>:not([data-app]) ${selector}`;
}

/** Holds the pages' style sheet to the page's text: its rules name elements, as any page's might. */
function holdSheet(rules: CSSRuleList): void {
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule) {
      rule.selectorText = rule.selectorText.split(/,\s*/u).map(textOnly).join(',');
    } else if (rule instanceof CSSMediaRule) holdSheet(rule.cssRules);
  }
}

/** Where what is posted for a day begins, after a name in a list: "Closed Tue, Dec 1" (posted.ts). */
const POSTED = / · [^·]* \p{L}{3}, \p{L}{3} \d{1,2}(?= · |; |$).*$/su;

/**
 * The lines of the page's own day: between the line under its name and the third heading (render.ts:
 * whether it is closed, the latest status, the chance).
 */
function dayLines(main: Element): Element[] {
  let headings = 0;
  return [...main.children].filter((element, i) => {
    if (element.tagName === 'H2') headings++;
    return i > 1 && headings < 3;
  });
}

/**
 * Whether the panel has what this part of a page says: the facts, and a list of schools (those near
 * a school, a district's own). With `lists`, not a list that says what is posted for one of them.
 */
function inPanel(part: Element | null, lists: boolean): boolean {
  if (part?.tagName !== 'UL') return part?.tagName === 'DL';
  if (part.querySelector('a[href^="/schools/"]') === null) return false;
  return !lists || ![...part.children].some((item) => POSTED.test(item.lastChild?.nodeValue ?? ''));
}

/**
 * What of the page's main part goes on standing beside a live panel: all that the panel does not say
 * itself. Its name with the line under it, its facts and its schools are the panel's own (`inPanel`),
 * and so are its day's lines, as they are now. What is posted for a district in a list, and the lines
 * under the districts near by, go too: from when the page was built, they would soon say another
 * thing than the live map. With `lists` those stay as they were served, for while no live file says
 * anything (page-day.ts).
 */
export function lasting(main: Element, lists = false): Element[] {
  const day = new Set(dayLines(main));
  let listed = false;
  return [...main.children].filter((element, i) => {
    const { tagName } = element;
    if (i < 2 || day.has(element)) return false;
    if (inPanel(tagName === 'H2' ? element.nextElementSibling : element, lists)) return false;
    if (lists) return true;
    if (tagName === 'UL') {
      for (const item of element.children) {
        const said = item.lastChild;
        if (said instanceof Text) said.data = said.data.replace(POSTED, '');
      }
    }
    // Under a list: the day it speaks of, and when that was. The way to all schools is a link.
    const under = listed && tagName === 'P' && element.querySelector('a') === null;
    listed = tagName === 'UL' || under;
    return !under;
  });
}

/**
 * What the page says of its own day, in its two parts: the answer with the latest status, and the
 * chance under the next heading. Each is one the page has a time for, or null: the words that point
 * to the live map in its place would lead nowhere there. The lines are taken out of `main`.
 */
export function ownDay(main: Element): NonNullable<ServedPage['day']> {
  const lines = dayLines(main);
  const chance = lines.findLastIndex((line) => line.tagName === 'H2');
  const part = (own: readonly Element[]): HTMLElement | null => {
    if (!own.some((line) => line.querySelector('time') !== null)) return null;
    const held = document.createElement('div');
    held.append(...own);
    return held;
  };
  return { status: part(lines.slice(0, chance)), chance: part(lines.slice(Math.max(chance, 0))) };
}

export function takeOver(parts: Takeover): void {
  const { front } = parts;
  const place = pagePlace(location.pathname);
  const root = document.documentElement;
  const { body, head } = document;
  if (place === null) return;

  let refreshed = false;
  const refresh = (): void => {
    if (refreshed) return;
    refreshed = true;
    for (const file of keepers(parts)) {
      const script = document.createElement('script');
      script.src = file;
      head.append(script);
    }
  };
  // The page's text: all the page holds but its first line, the site's name, which the map has.
  const said = [...body.children];
  const sheet = document.querySelector<HTMLLinkElement>('link[rel=stylesheet]');
  const viewport = document.querySelector('meta[name=viewport]');
  const description = document.querySelector('meta[name=description]');
  const canonical = document.querySelector<HTMLLinkElement>('link[rel=canonical]');
  const named = canonical?.href ?? '';
  const text = document.createElement('div');
  const asServed = document.createElement('div');
  const words = document.createElement('template');
  words.innerHTML = front.words;
  const served: ServedPage = {
    path: location.pathname,
    title: document.title,
    description: description?.getAttribute('content') ?? '',
    front: { title: front.title, description: front.description },
    text,
    asServed,
    words: words.content.firstElementChild as HTMLElement,
  };
  // From the start: a panel that cannot read its day has these lines in it as the two change places.
  const main = document.querySelector('main');
  if (main !== null) served.day = ownDay(main.cloneNode(true) as Element);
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
  for (const child of added.content.children) child.setAttribute('data-app', '');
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
    // What of the map ran before the loss may have named the page as the front page (page-link.ts).
    served.stays = true;
    served.words.remove();
    document.title = served.title;
    description?.setAttribute('content', served.description);
    if (canonical !== null) {
      canonical.href = named;
      head.append(canonical);
    }
    refresh();
  };

  const change = (): void => {
    settled = true;
    watch.disconnect();
    const reading = said.some((element) => element.contains(document.activeElement));
    for (const element of said) {
      // The map's page has the site's name, and a main part of its own.
      if (element.tagName === 'MAIN') {
        const whole = element.cloneNode(true) as Element;
        text.append(...lasting(element));
        asServed.append(...lasting(whole, true));
        served.day = ownDay(whole);
      }
      if (/^(?:NAV|FOOTER)$/u.test(element.tagName)) {
        // The way to the live map, with the dot after it: the reader is there, and a phone's browser
        // may be sent from the front page to the app's own (docs/getsnowlight.md).
        const map = element.querySelector('a[href="/"]');
        map?.nextSibling?.remove();
        map?.remove();
        asServed.append(element.cloneNode(true));
        text.append(element);
      } else element.remove();
    }
    sheet?.remove();
    viewport?.setAttribute('content', front.viewport);
    cover.remove();
    app.inert = false;
    app.removeAttribute('data-app');
    scrollTo(0, 0);
    // A reader who was at one of the text's links by the keyboard goes on in the panel.
    if (reading) app.querySelector<HTMLElement>('aside.detail')?.focus({ preventScroll: true });
  };

  // A page that says its day, with its time, says it until the panel does, however late the live
  // files are. Any other waits for them only as long as the map does (app/opener.ts).
  const dated = document.querySelector('main time') !== null;
  /** Whether the map's page can show: the panel says its answer, or what was open is closed. */
  let answered = false;
  const ready = (): boolean => {
    if (app.querySelector('main:not([data-static-shell])') === null) return false;
    // A kept theme's own style sheet, on its way (index.html).
    const theme = document.querySelector<HTMLLinkElement>('link#sl-theme');
    if (theme !== null && theme.sheet === null) return false;
    if (pagePlace(location.pathname) === null) return true;
    const panel = app.querySelector('aside.detail:not(.is-loading)');
    if (panel === null) return false;
    return panel.getAttribute('aria-busy') !== 'true' || (answered && !dated);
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

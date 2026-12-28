import type { Plugin } from 'vite';

/** Matches `%copy.some.path%` placeholders in index.html. */
const TOKEN = /%copy\.([A-Za-z0-9_.]+)%/g;

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

function lookup(source: unknown, path: string): string {
  let node: unknown = source;
  for (const key of path.split('.')) {
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, key)) {
      throw new Error(`html-copy: "copy.${path}" does not exist in src/copy.ts`);
    }
    node = (node as Record<string, unknown>)[key];
  }
  if (typeof node !== 'string') {
    throw new Error(`html-copy: "copy.${path}" is not a string`);
  }
  return node;
}

/**
 * Replaces every `%copy.path%` placeholder with the HTML-escaped string from
 * the copy object, so index.html never carries a string of its own.
 */
export function renderHtmlCopy(html: string, source: unknown): string {
  return html.replace(TOKEN, (_match, path: string) => escapeHtml(lookup(source, path)));
}

/** Vite plugin that fills index.html placeholders from src/copy.ts. */
export function htmlCopy(source: unknown): Plugin {
  return {
    name: 'snowlight:html-copy',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => renderHtmlCopy(html, source),
    },
  };
}

/**
 * The tree pages fill their placeholders from: copy.ts's `copy`, with the
 * waitlist's words (src/copy-waitlist.ts) under `waitlist`, so a page writes
 * %copy.waitlist.headline%, the getsnowlight landing's (src/copy-get.ts)
 * under `get`, the front page's own links' (src/copy-front-links.ts) under
 * `links`, the invite page's (src/copy-join.ts) under `join`, and the page's for
 * people whose program asks the API (src/copy-developers.ts) under `developers`. Their
 * words stay out of copy.ts, so the map's first script ships none of them.
 */
export function pageCopy(
  copy: object,
  waitlistCopy: object | undefined,
  getCopy?: object,
  frontLinksCopy?: object,
  joinCopy?: object,
  developersCopy?: object,
): object {
  const parts = Object.entries({
    waitlist: waitlistCopy,
    get: getCopy,
    links: frontLinksCopy,
    join: joinCopy,
    developers: developersCopy,
  }).filter(([, words]) => words !== undefined);
  if (parts.length === 0) return copy;
  for (const [name] of parts) {
    if (Object.hasOwn(copy, name)) {
      throw new Error(`html-copy: copy.ts has its own "${name}"; rename one of them`);
    }
  }
  return { ...copy, ...Object.fromEntries(parts) };
}

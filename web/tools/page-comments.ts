import { minifySync } from 'vite';
import type { Plugin } from 'vite';

import { tight } from '../src/pages/tight.ts';
import { leanLines } from './lean-lines.ts';

/**
 * The map's built page without what is there for its readers alone: index.html explains itself in
 * HTML comments and in its inline scripts' comments, and sets its markup and those scripts in by
 * lines, and a phone downloads none of it (e2e/shell.spec.ts PAGE_GZIP_BUDGET). A marker of one word,
 * `<!-- answer -->`, stays: a later step puts something in its place (tools/front-answer.ts). Those
 * around a part, `<!-- geo:still:start -->`, go: the scripts that look for them read index.html.
 */
const COMMENT = /[ \t]*<!--([\s\S]*?)-->[ \t]*\n?/gu;
const MARKER = /^ [\w-]+ $/u;
/** A classic inline script: no src and no type, or a JavaScript one. */
const SCRIPT =
  /(<script(?![^>]*\bsrc=)(?![^>]*\btype="(?!text\/javascript")[^"]*")[^>]*>)([\s\S]*?)(<\/script>)/gu;
/** The page's facts for a search engine, JSON that needs no space between its parts. */
const FACTS = /(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/gu;
/** What keeps its lines: a script, a style sheet, and text shown or kept as it is written. */
const WHOLE = /(<(script|style|pre|textarea|template)\b[\s\S]*?<\/\2\s*>)/giu;
/** The same, to split by: every second part is one of them. */
const WHOLE_SPLIT =
  /(<(?:script|style|pre|textarea|template)\b[\s\S]*?<\/(?:script|style|pre|textarea|template)\s*>)/giu;
/** A line's end with the space around it, which HTML reads as one space. */
const LINE = /[ \t]*\n\s*/gu;

/**
 * A classic script's code minified, its own names inside functions shortened and its globals
 * kept; one the minifier cannot read is left as it is. No syntax newer than ES2019, so an older
 * browser runs what it ran before.
 */
export function leanScript(code: string): string {
  if (code.trim() === '') return code;
  const out = minifySync('inline.js', code, {
    module: false,
    compress: { target: 'es2019' },
    mangle: { toplevel: false },
  });
  // A "</script" inside a string comes out escaped, so none ends the element early.
  return out.errors.length > 0 ? code : out.code.trim();
}

/** The markup with each line's end and indent as one space; WHOLE's elements as they are. */
export function joinLines(html: string): string {
  let out = '';
  let from = 0;
  for (const match of html.matchAll(WHOLE)) {
    out += html.slice(from, match.index).replace(LINE, ' ') + match[0];
    from = match.index + match[0].length;
  }
  return out + html.slice(from).replace(LINE, ' ');
}

/** The state lines of the still map, a path that is only stroked (.still-state). */
const STATE_LINES = /(<path\b[^>]*\bclass="still-state"[^>]*\bd=")([^"]+)(")/gu;
/** A tag of the page's markup: none of its attributes holds a ">". */
const TAG = /<\/?[a-z][^>]*>/giu;
/** A space at a paragraph's start or end, which nothing shows. */
const EDGE = /(<p(?: [^>]*)?>) | (?=<\/p>)/gu;
/**
 * What Lightning CSS writes beside `color-scheme` for light-dark(), which this page does not use.
 */
const SCHEME_VARS = '--lightningcss-light: ;--lightningcss-dark:initial;';

/**
 * A tag without the space before its end and the quotes it can do without. One that closes itself
 * ("/>", a shape of the still) keeps the space, or the slash would be the last value's.
 */
function leanTag(tag: string): string {
  return tight(tag.replace(/\s*\/>$/u, ' />').replace(/\s+>$/u, '>'));
}

/**
 * The body with nothing in it that says nothing: no space before a tag's end or at a paragraph's
 * edges, no quotes around a value that needs none, as on the school pages (src/pages/tight.ts), and
 * the still's state lines in fewer characters (lean-lines.ts). Every element keeps its end tag and
 * every space between two.
 */
export function leanBody(html: string): string {
  const start = html.indexOf('<body');
  if (start < 0) return html;
  const body = html
    .slice(start)
    .replace(STATE_LINES, (_all, open: string, d: string, close: string) =>
      [open, leanLines(d), close].join(''),
    )
    .split(WHOLE_SPLIT)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(TAG, leanTag).replace(EDGE, '$1')))
    .join('');
  return html.slice(0, start) + body;
}

/** The page's own style without SCHEME_VARS, where nothing reads them. */
export function leanStyle(html: string): string {
  return html.includes('var(--lightningcss-') ? html : html.replaceAll(SCHEME_VARS, '');
}

/** The page without its comments, but for what a later step fills in. */
export function dropComments(html: string): string {
  return html
    .replace(COMMENT, (all, text: string) => (MARKER.test(text) ? all : ''))
    .replace(
      SCRIPT,
      (_all, open: string, code: string, close: string) => `${open}${leanScript(code)}${close}`,
    )
    .replace(
      FACTS,
      (_all, open: string, json: string, close: string) =>
        `${open}${JSON.stringify(JSON.parse(json))}${close}`,
    );
}

/** The Vite plugin, for the map's own index.html (and no other page). */
export function pageComments(): Plugin {
  return {
    name: 'snowlight:page-comments',
    transformIndexHtml: {
      order: 'post',
      handler(html, context) {
        return context.path === '/index.html'
          ? leanStyle(leanBody(joinLines(dropComments(html))))
          : html;
      },
    },
  };
}

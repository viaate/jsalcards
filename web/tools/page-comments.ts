import { minifySync } from 'vite';
import type { Plugin } from 'vite';

/**
 * The map's built page without what is there for its readers alone: index.html explains itself in
 * HTML comments and in its inline scripts' comments, and sets its markup and those scripts in by
 * lines, and a phone downloads none of it (e2e/shell.spec.ts PAGE_GZIP_BUDGET). A marker comment,
 * `<!-- name:part:start -->` and the like, stays, since the build's own scripts look for them
 * (scripts/build-geo.mjs geo:still).
 */
const COMMENT = /[ \t]*<!--([\s\S]*?)-->[ \t]*\n?/gu;
const MARKER = /^ [\w-]+(?::[\w-]+)* $/u;
/** A classic inline script: no src and no type, or a JavaScript one. */
const SCRIPT =
  /(<script(?![^>]*\bsrc=)(?![^>]*\btype="(?!text\/javascript")[^"]*")[^>]*>)([\s\S]*?)(<\/script>)/gu;
/** The page's facts for a search engine, JSON that needs no space between its parts. */
const FACTS = /(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/gu;
/** What keeps its lines: a script, a style sheet, and text shown or kept as it is written. */
const WHOLE = /(<(script|style|pre|textarea|template)\b[\s\S]*?<\/\2\s*>)/giu;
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

/** The page without its comments, its markers kept. */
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
        return context.path === '/index.html' ? joinLines(dropComments(html)) : html;
      },
    },
  };
}

/**
 * A page's markup without the quotes HTML does not need: there are some 136,000 pages, and GitHub
 * Pages takes 1 GB. Every browser, crawler and HTML parser reads the same page from it, element for
 * element (tests/pages-size.test.ts parses both): the HTML standard says which attribute values
 * need none ("Unquoted attribute value syntax").
 *
 * Every element keeps its end tag, though the standard lets a page leave many out: tools that turn
 * a page into plain text or Markdown often put none in, and nest each list item in the one before
 * it, or take the whole page for a part of its head.
 */

/**
 * An attribute whose value needs no quotes. A quote in a page's text is always written `&quot;`
 * (render.ts escapeHtml), so nothing but an attribute has one.
 */
const QUOTED = / ([a-z-]+)="([^\s"'=<>`]+)"/gu;

/** A piece of a page's body, tight. For markup alone, never a script. */
export function tight(markup: string): string {
  return markup.replace(QUOTED, ' $1=$2');
}

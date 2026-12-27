/**
 * A page's markup without the bytes HTML does not need: there are some 136,000 pages, and GitHub
 * Pages takes 1 GB. Every browser, crawler and HTML parser reads the same page from it, element for
 * element (tests/pages-size.test.ts parses both): the HTML standard says which end tags may be left
 * out ("Optional tags") and which attribute values need no quotes ("Unquoted attribute value
 * syntax").
 */

/** The end tags a page leaves out: each ends where the next block, or its parent's end, begins. */
const ENDS = /<\/(?:li|p|dt|dd)>/gu;

/**
 * An attribute whose value needs no quotes. A quote in a page's text is always written `&quot;`
 * (render.ts escapeHtml), so nothing but an attribute has one.
 */
const QUOTED = / ([a-z-]+)="([^\s"'=<>`]+)"/gu;

/**
 * A piece of a page's body, tight. For markup alone, never a script; and only where a paragraph or
 * a list item is followed by another block or by its parent's end, never by loose text.
 */
export function tight(markup: string): string {
  return markup.replace(ENDS, '').replace(QUOTED, ' $1=$2');
}

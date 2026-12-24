/**
 * A school page's markup without what HTML lets a page leave out: the quotes around an attribute's
 * value that needs none, and the end tags the next tag implies
 * (https://html.spec.whatwg.org/multipage/syntax.html#optional-tags). A browser reads the very same
 * page. The site has some 141,000 of them and may be at most 1 GB (docs/school-pages.md), so what
 * says nothing is not written.
 *
 * It reads a page as render.ts writes one: "<" and ">" are escaped in every text and value, and a
 * script holds no "<", so what stands between the two is a tag.
 */
const TAG = /<[a-z][^<>]*>/gu;
const QUOTED = / ([a-z-]+)="([^\s"'=<>`]+)"/gu;

/** The end tags what follows implies: of a list's item, a term, its facts, a paragraph, the page. */
const IMPLIED =
  /<\/li>(?=<li|<\/[uo]l>)|<\/d[td]>(?=<d[td]|<\/dl>)|<\/p>(?=<(?:p|ul|h[1-6]|section|footer)[ >]|<\/(?:section|main)>)|<\/head>(?=<body>)|<\/body><\/html>/gu;

export function compact(html: string): string {
  return html
    .replace(TAG, (tag) => (tag.includes('="') ? tag.replace(QUOTED, ' $1=$2') : tag))
    .replace(IMPLIED, '');
}

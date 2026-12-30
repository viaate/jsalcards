/**
 * The addresses of the school and district pages, as the map reads them: a school or a district
 * has one address, its own page's (pages/slug.ts), and the map opens on it in place. Told by its
 * form alone, so it needs neither the directory nor any other module: the address store (url.ts),
 * the modes and the page's canonical link read it, and index.html and app/opener.ts, which run
 * before any of them, carry the same pattern (state/tests/page-path.test.ts holds them to it).
 *
 *   /schools/<st>/<name>-<NCES id>/       12 digits, or 8 characters for a private school
 *   /districts/<st>/<name>-<NCES id>/     7 digits
 */

export interface PagePlace {
  readonly kind: 'school' | 'district';
  readonly id: string;
}

const PAGE_PATH = /^\/(school|district)s\/[a-z]{2}\/[^/]+-(\d{12}|\d{7}|[0-9A-Z]{8})\/?$/u;

/** What the page at `pathname` is about, or null for any other address. */
export function pagePlace(pathname: string): PagePlace | null {
  const [, kind, id] = PAGE_PATH.exec(pathname) ?? [];
  if (kind === undefined || id === undefined) return null;
  // Seven digits name a district, and never a school.
  if ((kind === 'district') !== /^\d{7}$/u.test(id)) return null;
  return { kind: kind as PagePlace['kind'], id };
}

/**
 * The path of the map with nothing open: the front page's for a school's or a district's page,
 * which are only ever built at the site's root, and any other path as it is.
 */
export function frontPath(pathname: string): string {
  return pagePlace(pathname) === null ? pathname : '/';
}

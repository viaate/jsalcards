/**
 * The school pages' addresses (tools/school-pages.ts), each under the site's root and ending in
 * "/", as GitHub Pages serves a folder's index.html:
 *
 *   /schools/                          the list of states
 *   /schools/<st>/                     a state: its districts, and a link to its private schools
 *   /schools/<st>/private/             a state's private schools
 *   /schools/<st>/<slug>-<id>/         a school, by its NCES id (12 digits public, 8 private)
 *   /districts/<st>/<slug>-<leaid>/    a district, by its NCES id (7 digits)
 *
 * The id makes each address unique and stable; the slug is the shown name made plain. "private"
 * can never be a school's folder: a school's always ends in "-<id>".
 */

/** A slug's most characters. */
export const SLUG_MAX = 60;

/**
 * A name made plain for an address: accents dropped, lower case, "&" as "and", every other run of
 * characters that are neither letters nor digits as one "-", at most SLUG_MAX characters, no "-"
 * at either end; `fallback` when nothing is left.
 */
export function slugOf(name: string, fallback = 'school'): string {
  const plain = name
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/&/gu, ' and ')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/u, '');
  return plain === '' ? fallback : plain;
}

/** A state's folder: its USPS code in lower case. */
function stateFolder(state: string): string {
  return state.toLowerCase();
}

/** "/schools/". */
export const INDEX_PATH = '/schools/';

/** "/schools/ca/". */
export function statePath(state: string): string {
  return `${INDEX_PATH}${stateFolder(state)}/`;
}

/** "/schools/ca/private/". */
export function privatePath(state: string): string {
  return `${statePath(state)}private/`;
}

/** "/schools/ca/hollywood-senior-high-062271003088/". */
export function schoolPath(state: string, name: string, id: string): string {
  return `${statePath(state)}${slugOf(name)}-${id}/`;
}

/** "/districts/ca/los-angeles-unified-0622710/". */
export function districtPath(state: string, name: string, id: string): string {
  return `/districts/${stateFolder(state)}/${slugOf(name, 'district')}-${id}/`;
}

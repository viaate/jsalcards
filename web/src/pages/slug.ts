/**
 * The school pages' addresses (tools/school-pages.ts), each under the site's root and ending in
 * "/", as GitHub Pages serves a folder's index.html:
 *
 *   /about/                            what the site is
 *   /snow-day-chance/                  where a snow day is most likely, and how the chance is made
 *   /schools/                          the list of states
 *   /schools/<st>/                     a state: its districts, and a link to its private schools
 *   /schools/<st>/private/             a state's private schools
 *   /schools/<st>/<slug>-<id>/         a school, by its NCES id (12 digits public, 8 private)
 *   /districts/<st>/<slug>-<leaid>/    a district, by its NCES id (7 digits)
 *   /schools/<st>/names/<ab>.txt       a state's schools whose names start with <ab>, as text
 *   /schools/ids/<key>.txt             the schools whose NCES ids start with <key> (idKey), as text
 *
 * The id makes each address unique and stable; the slug is the shown name made plain. "private"
 * and "names" can never be a school's folder: a school's always ends in
 * "-<id>". Nor can "ids" be a state's: a state's folder is its two letters.
 */

/** The site's own address, which every canonical address starts with. */
export const SITE = 'https://snowlightmap.com';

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

/** Where a school's answer is asked for by its name, as a page of plain words (docs/ask.md). */
export const ASK = 'https://api.snowlightmap.com/ask';
/** The question every page shows as its example. */
export const ASK_EXAMPLE = 'Hollywood Senior High Los Angeles CA';
/** With others: /ask, /about/ and the guide for tools have each as a link that works. */
export const ASK_EXAMPLES = [
  ASK_EXAMPLE,
  'Pioneer High School Ann Arbor MI',
  'Ann Arbor Public Schools MI',
] as const;

/** The address of a question: "…/ask?q=Hollywood+Senior+High", or of one in `state` alone. */
export function askAddress(question: string, state: string | null = null): string {
  const words = encodeURIComponent(question).replace(/%20/gu, '+');
  return `${ASK}?${state === null ? '' : `state=${stateFolder(state)}&`}q=${words}`;
}

/** "/schools/". */
export const INDEX_PATH = '/schools/';

/** The page that says what the site is (about.ts). */
export const ABOUT_PATH = '/about/';

/** The page for the chance of a snow day tomorrow, across the country (snow-day.ts). */
export const SNOW_DAY_PATH = '/snow-day-chance/';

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

/** How many of a name's first letters and digits name its list, before a long one is split. */
export const NAME_KEY = 2;

/**
 * A name's letters and digits, accents dropped and in lower case, spaces and punctuation left
 * out ("hollywoodseniorhigh", "amconsolidated" for "A&M Consolidated"); "0" for a name with none.
 */
export function plainName(name: string): string {
  const plain = name
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '');
  return plain === '' ? '0' : plain;
}

/** The list a name is in: its plain name's first `length` characters ("ho"). */
export function nameKey(name: string, length = NAME_KEY): string {
  return plainName(name).slice(0, length);
}

/** "/schools/ca/names/ho.txt". */
export function namesPath(state: string, key: string): string {
  return `${statePath(state)}names/${key}.txt`;
}

/** "/schools/ca/names/sa-districts.txt": districts alone, where a letter has too many for its list. */
export function districtNamesPath(state: string, key: string): string {
  return `${statePath(state)}names/${key}-districts.txt`;
}

/** How many of a public school's 12-digit NCES id name its id file: its state and district. */
export const ID_KEY_PUBLIC = 7;
/** How many of any other id (a private school's 8 characters) name its id file. */
export const ID_KEY_OTHER = 5;

/**
 * The id file a school is in: a public school's by the first ID_KEY_PUBLIC digits of its id (its
 * district's NCES id, "0622710"), any other by its first ID_KEY_OTHER characters. The two never
 * share a file, as their keys differ in length.
 */
export function idKey(id: string): string {
  return id.slice(0, /^\d{12}$/u.test(id) ? ID_KEY_PUBLIC : ID_KEY_OTHER);
}

/** "/schools/ids/0622710.txt". */
export function idsPath(key: string): string {
  return `${INDEX_PATH}ids/${key}.txt`;
}

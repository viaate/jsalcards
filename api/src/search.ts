/**
 * GET /v1/search?q=<school name>&state=<two-letter state>: finds schools by name in the site's own
 * plain-text name lists (snowlightmap.com/schools/<st>/names/<ab>.txt) and answers each with its
 * page and its latest status and snow-day chance lines from the id files
 * (snowlightmap.com/schools/ids/<key>.txt), as JSON. Read only, open to any origin; it keeps no
 * data of its own, so its answers are exactly what the site's pages show, Updated times included.
 */

export const SITE = 'https://snowlightmap.com';
/** Results answered at most, each with its status and chance. */
export const SEARCH_LIMIT = 8;
/** How deep a long name list is followed by its next letters (the site splits to 4). */
const MOST_KEY = 4;

export interface SchoolFound {
  readonly name: string;
  readonly city: string;
  readonly grades: string;
  readonly kind: string;
  readonly url: string;
  readonly id: string | null;
  readonly status: string | null;
  readonly chance: string | null;
}

type Fetcher = (url: string) => Promise<Response>;

/** Letters and digits, accents dropped, lower case: as the site keys its name lists. */
export function plainName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '');
}

async function text(fetcher: Fetcher, url: string): Promise<string | null> {
  const response = await fetcher(url);
  return response.ok ? await response.text() : null;
}

/** The school lines of the name list that holds `plain`, following a split list to its longer one. */
async function nameLines(fetcher: Fetcher, state: string, plain: string): Promise<string[]> {
  let key = plain.slice(0, 2);
  const lines: string[] = [];
  for (let depth = 2; depth <= MOST_KEY; depth++) {
    const body = await text(fetcher, `${SITE}/schools/${state}/names/${key}.txt`);
    if (body === null) break;
    let next: string | null = null;
    for (const line of body.split('\n')) {
      if (line.includes(' | ')) lines.push(line);
      const pointer = /^([A-Z0-9]+): https:\/\//u.exec(line);
      if (pointer?.[1] !== undefined && plain.startsWith(pointer[1].toLowerCase()))
        next = pointer[1].toLowerCase();
    }
    if (next === null) break;
    key = next;
  }
  return lines;
}

/** The id file key of a school id: a public id's first 7 digits, another's first 5 characters. */
export function idKey(id: string): string {
  return id.slice(0, /^\d{12}$/u.test(id) ? 7 : 5);
}

/** The first `most` schools of a state by name, without their status and chance. */
export async function schoolsNamed(
  query: string,
  state: string,
  fetcher: Fetcher,
  most: number,
): Promise<SchoolFound[]> {
  const wanted = [plainName(query), plainName(query.replace(/^the\s+/iu, ''))];
  const lines = await nameLines(fetcher, state, wanted[1] ?? wanted[0] ?? '');
  const seen = new Set<string>();
  const found: SchoolFound[] = [];
  for (const line of lines) {
    const [name = '', city = '', grades = '', kind = '', url = ''] = line.split(' | ');
    const plain = plainName(name);
    const bare = plainName(name.replace(/^the\s+/iu, ''));
    if (!wanted.some((want) => want !== '' && (plain.startsWith(want) || bare.startsWith(want))))
      continue;
    if (seen.has(url)) continue;
    seen.add(url);
    const id = /-([0-9A-Za-z]{8,12})\/$/u.exec(url)?.[1] ?? null;
    found.push({ name, city, grades, kind, url, id, status: null, chance: null });
    if (found.length >= most) break;
  }
  return found;
}

export async function searchSchools(
  query: string,
  state: string,
  fetcher: Fetcher = (url) => fetch(url),
): Promise<SchoolFound[]> {
  const found = await schoolsNamed(query, state, fetcher, SEARCH_LIMIT);
  const files = new Map<string, Promise<string | null>>();
  return Promise.all(
    found.map(async (school) => {
      if (school.id === null) return school;
      const key = idKey(school.id);
      if (!files.has(key)) files.set(key, text(fetcher, `${SITE}/schools/ids/${key}.txt`));
      const body = (await files.get(key)) ?? '';
      const line = body.split('\n').find((row) => row.startsWith(`${school.id ?? ''} | `));
      const fields = line?.split(' | ') ?? [];
      return { ...school, status: fields[3] ?? null, chance: fields[4] ?? null };
    }),
  );
}

/** The route: 400 with how to call it when the query is too short or the state is not two letters. */
export async function search(url: URL, fetcher?: Fetcher): Promise<Response> {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=300',
  };
  const query = (url.searchParams.get('q') ?? '').slice(0, 120);
  const state = (url.searchParams.get('state') ?? '').toLowerCase();
  if (!/^[a-z]{2}$/u.test(state) || plainName(query).length < 2) {
    return new Response(
      JSON.stringify({
        error: 'bad_request',
        usage:
          'GET /v1/search?q=<school name, 2 letters or more>&state=<two-letter state, e.g. mo>',
      }),
      { status: 400, headers },
    );
  }
  const results = await searchSchools(query, state, fetcher);
  return new Response(
    JSON.stringify({
      query,
      state,
      results,
      note: 'Each status and chance line ends with its Updated time. Open the school page for the current status.',
    }),
    { status: 200, headers },
  );
}

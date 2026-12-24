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
/** Name lists read at most for one search; with an id file a result, well under a Worker's 50 fetches. */
const MOST_LISTS = 12;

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

/**
 * The school lines of the name lists that hold `plain`: a list the site split is followed by the
 * next letters of `plain` and, where `plain` ends, into its longer lists, until SEARCH_LIMIT
 * schools are found. After a digit the lists that go on with a letter come first: PS 1 before PS 10.
 */
async function nameLines(fetcher: Fetcher, state: string, plain: string): Promise<Set<string>> {
  const lines = new Set<string>();
  /** The lines whose names are sure to start with `plain`, as their list's key does. */
  const sure = new Set<string>();
  const keys = [plain.slice(0, 2)];
  for (let read = 0; read < MOST_LISTS && sure.size < SEARCH_LIMIT; read++) {
    const key = keys.shift();
    if (key === undefined) break;
    const body = await text(fetcher, `${SITE}/schools/${state}/names/${key}.txt`);
    const longer: string[] = [];
    for (const line of (body ?? '').split('\n')) {
      // A school's line ends with its page; the list's heading names the same columns.
      if (line.includes(' | https://')) {
        lines.add(line);
        if (key.startsWith(plain)) sure.add(line);
      }
      const pointer = /^([A-Z0-9]+): https:\/\//u.exec(line)?.[1]?.toLowerCase();
      if (pointer !== undefined && (plain.startsWith(pointer) || pointer.startsWith(plain)))
        longer.push(pointer);
    }
    const digit = (to: string): number => (/\d$/u.test(to) ? 1 : 0);
    if (digit(plain) === 1) longer.sort((one, other) => digit(one) - digit(other));
    keys.unshift(...longer);
  }
  return lines;
}

/** The id file key of a school id: a public id's first 7 digits, another's first 5 characters. */
export function idKey(id: string): string {
  return id.slice(0, /^\d{12}$/u.test(id) ? 7 : 5);
}

export async function searchSchools(
  query: string,
  state: string,
  fetcher: Fetcher = (url) => fetch(url),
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
    if (found.length >= SEARCH_LIMIT) break;
  }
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

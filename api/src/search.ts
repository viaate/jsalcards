/**
 * GET /v1/search?q=<name>&state=<state>: the site's public question, "is this school closed and what
 * is its chance of a snow day" (docs/ask.md). `q` is a school or a district as people say it, with
 * or without its town and state; `state` (two letters or the name) may be left out. Read only, open
 * to any origin, no key.
 *
 * `answer`, `match` and `matches` are the finder's (ask.ts), typed and from the live files. `results`
 * is what this address gave before it had them, kept as it was for whoever reads it: up to eight
 * schools, each with its status and chance lines as the site's id files write them
 * (snowlightmap.com/schools/ids/<key>.txt), those whose names only start with `q` after the finder's,
 * or before what it found without some of the words.
 */
import { schoolPath } from '../../web/src/pages/slug.ts';
import { ask, stateGiven } from './ask';
import { SAID_MOST, TEXT_MOST, type Match } from './finder';
import { Unreadable } from './open/answer';
import { Reader } from './open/source';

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

/** The finder's schools as the site's name lists give one. */
function foundAs({ entry }: Match): SchoolFound {
  return {
    name: entry.name,
    city: entry.town ?? '',
    grades: entry.grades ?? '',
    kind: entry.id.length === 12 ? 'Public' : 'Private',
    url: SITE + schoolPath(entry.state, entry.name, entry.id),
    id: entry.id,
    status: null,
    chance: null,
  };
}

/** The schools with their status and chance lines from the id files. */
async function withLines(found: readonly SchoolFound[], fetcher: Fetcher): Promise<SchoolFound[]> {
  const files = new Map<string, Promise<string | null>>();
  return Promise.all(
    found.map(async (school) => {
      if (school.id === null) return school;
      const key = idKey(school.id);
      if (!files.has(key)) files.set(key, text(fetcher, `${SITE}/schools/ids/${key}.txt`));
      const body = (await files.get(key)) ?? '';
      // Hundreds of schools are in one file: only this one's line is cut out.
      const from = body.startsWith(`${school.id} | `) ? 0 : body.indexOf(`\n${school.id} | `) + 1;
      const to = body.indexOf('\n', from);
      const line = body.slice(from, to < 0 ? undefined : to);
      const fields = line.startsWith(`${school.id} | `) ? line.split(' | ') : [];
      return { ...school, status: fields[3] ?? null, chance: fields[4] ?? null };
    }),
  );
}

const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
} as const;
/** An answer is asked for again after a minute, as the live files are (docs/ask.md, How old). */
const FRESH = { ...HEADERS, 'Cache-Control': 'public, max-age=60' };

const USAGE =
  'GET /v1/search?q=<school or district as people say it, 2 letters or more>&state=<two-letter state, e.g. mo; may be left out>';

/** The route: 400 with how to call it (`usage`) for a name too short or a state that is none. */
export async function search(url: URL, now: number, usage = USAGE): Promise<Response> {
  // One letter more than is read, so that the finder knows a text that is too long.
  const asking = (url.searchParams.get('q') ?? '').trim().slice(0, TEXT_MOST + 1);
  // What is said back of it. Half a character at the cut is none.
  const query = asking.slice(0, SAID_MOST).replace(/[\ud800-\udbff]$/u, '');
  const given = url.searchParams.get('state');
  const state = stateGiven(given);
  if (state === undefined || plainName(query).length < 2) {
    return new Response(JSON.stringify({ error: 'bad_request', usage }), {
      status: 400,
      headers: { ...HEADERS, 'Cache-Control': 'public, max-age=300' },
    });
  }
  const reader = new Reader(now);
  const fetcher: Fetcher = (address) => reader.get(address);
  const asked = await ask(asking, state, now, reader).catch((error: unknown) => {
    console.error('search', error instanceof Unreadable ? error.message : 'failed');
    return null;
  });
  if (asked === null && state === null)
    return new Response(
      JSON.stringify({
        error: 'try_again',
        message: 'Snowlight could not look now. Try again in a minute.',
      }),
      { status: 503, headers: { ...HEADERS, 'Cache-Control': 'no-store', 'Retry-After': '60' } },
    );
  const schools = (asked?.placed.finding.found ?? [])
    .filter(({ entry }) => !entry.isDistrict)
    .slice(0, SEARCH_LIMIT)
    .map(foundAs);
  // Half a name, as somebody types it: only a state's own lists have those. One word can be half of
  // another ("Holly"); more words that name a school are no half of one.
  const half = schools.length === 0 || asked?.answer.match === 'close' || !/\S\s+\S/u.test(query);
  // Found without a word that nothing has: "Pine Hol" is half a name before it is "Pine".
  const isLess = (asked?.placed.finding.without.length ?? 0) > 0;
  const named =
    state === null || !half
      ? []
      : await schoolsNamed(query, state.toLowerCase(), fetcher, SEARCH_LIMIT).catch(() => []);
  const [first, then] = isLess ? [named, schools] : [schools, named];
  const ids = new Set(first.map(({ id }) => id));
  const results = await withLines(
    [...first, ...then.filter(({ id }) => !ids.has(id))].slice(0, SEARCH_LIMIT),
    async (address) => {
      try {
        return await fetcher(address);
      } catch {
        return new Response(null, { status: 504 });
      }
    },
  );
  return new Response(
    JSON.stringify({
      query,
      state: state?.toLowerCase() ?? null,
      ...(asked?.answer ?? {
        match: 'none',
        match_count: 0,
        matches: [],
        answer: 'Snowlight could not look this up now. Try again in a minute.',
      }),
      results,
      note: 'Each status and chance line ends with its Updated time. Open the school page for the current status.',
    }),
    {
      status: 200,
      // Nobody keeps an answer whose files were out of reach.
      headers: asked === null || asked.unread ? { ...HEADERS, 'Cache-Control': 'no-store' } : FRESH,
    },
  );
}

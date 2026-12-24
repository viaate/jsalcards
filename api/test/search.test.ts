import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { idKey, plainName, search, searchSchools, SITE } from '../src/search.ts';

const NAMES: Record<string, string> = {
  [`${SITE}/schools/ca/names/ho.txt`]: [
    'Schools in California whose names start with HO, by their next letter or digit.',
    `HOL: ${SITE}/schools/ca/names/hol.txt`,
    '',
  ].join('\n'),
  [`${SITE}/schools/ca/names/hol.txt`]: [
    'Schools in California whose names start with HOL. Each line: name | city | grades | Public or Private | page',
    `Hollywood Senior High | Los Angeles | 9–12 | Public | ${SITE}/schools/ca/hollywood-senior-high-062271003088/`,
    `Holly Avenue Elementary | Arcadia | K–5 | Public | ${SITE}/schools/ca/holly-avenue-elementary-060000000001/`,
    '',
  ].join('\n'),
  [`${SITE}/schools/ids/0622710.txt`]: [
    'Schools whose NCES id starts with 0622710.',
    `062271003088 | Hollywood Senior High | Los Angeles, CA | No closing posted for Tue, Dec 1 · Updated Tue, Dec 1, 4:00 PM PST | Chance of no school on Wed, Dec 2: 1% · Updated Tue, Dec 1, 3:37 PM PST | ${SITE}/schools/ca/hollywood-senior-high-062271003088/`,
    '',
  ].join('\n'),
};
const fetcher = (url: string): Promise<Response> =>
  Promise.resolve(
    url in NAMES ? new Response(NAMES[url]) : new Response('not found', { status: 404 }),
  );

describe('search', () => {
  it('keys names and ids as the site does', () => {
    assert.equal(plainName('The Lakeview School'), 'thelakeviewschool');
    assert.equal(idKey('062271003088'), '0622710');
    assert.equal(idKey('A1234567'), 'A1234');
  });

  it('follows a split name list and answers with the page, status and chance', async () => {
    const found = await searchSchools('hollywood senior', 'ca', fetcher);
    assert.equal(found.length, 1);
    assert.equal(found[0]?.url, `${SITE}/schools/ca/hollywood-senior-high-062271003088/`);
    assert.match(found[0]?.status ?? '', /^No closing posted for Tue, Dec 1 · Updated /u);
    assert.match(found[0]?.chance ?? '', /^Chance of no school on Wed, Dec 2: 1% · Updated /u);
  });

  it('answers a bad query with how to call it, and a good one as open JSON', async () => {
    const bad = await search(new URL('https://api.test/v1/search?q=h&state=california'), fetcher);
    assert.equal(bad.status, 400);
    assert.match(((await bad.json()) as { usage: string }).usage, /state=<two-letter state/u);
    const good = await search(new URL('https://api.test/v1/search?q=holly&state=CA'), fetcher);
    assert.equal(good.status, 200);
    assert.equal(good.headers.get('Access-Control-Allow-Origin'), '*');
    const body = (await good.json()) as { results: { name: string }[] };
    assert.deepEqual(
      body.results.map((school) => school.name),
      ['Hollywood Senior High', 'Holly Avenue Elementary'],
    );
  });

  /** A list's first line, as the site writes it: it names the columns, so it looks like a school. */
  const HEADING =
    'Schools in New York whose names start so. Each line: name | city | grades | Public or Private | page';

  /** Made-up name lists: `names` by their key, `longer` the keys a split list points to. */
  function lists(
    split: Record<string, { names?: string[]; longer?: string[] }>,
    read: string[] = [],
  ): typeof fetcher {
    const files = new Map<string, string>();
    for (const [key, { names = [], longer = [] }] of Object.entries(split)) {
      const lines = names.map((name) => {
        const page = `${SITE}/schools/ny/${name.toLowerCase().replaceAll(' ', '-')}/`;
        return `${name} | Lakeview | K–5 | Public | ${page}`;
      });
      const pointers = longer.map(
        (to) => `${to}: ${SITE}/schools/ny/names/${to.toLowerCase()}.txt`,
      );
      files.set(
        `${SITE}/schools/ny/names/${key}.txt`,
        [HEADING, ...lines, ...pointers, ''].join('\n'),
      );
    }
    return (url) => {
      read.push(url.replace(/^.*\/|\.txt$/gu, ''));
      const body = files.get(url);
      return Promise.resolve(
        body === undefined ? new Response('not found', { status: 404 }) : new Response(body),
      );
    };
  }
  const many = (start: string): string[] =>
    Array.from({ length: 6 }, (_, at) => `${start}${String.fromCharCode(97 + at)}`);

  it('finds a school whose short name ends where the site split its list', async () => {
    const split = lists({
      ps: { longer: ['PS1', 'PS2'] },
      ps1: { longer: ['PS10', 'PS11', 'PS1A', 'PS1B'] },
      ps10: { names: many('PS 10 Maple ') },
      ps11: { names: many('PS 11 Cedar ') },
      ps1a: { names: ['PS 1 Aspen'] },
      ps1b: { names: ['PS 1 Birch'] },
      ps2: { names: ['PS 2'], longer: ['PS20', 'PS2A'] },
      ps20: { names: many('PS 20 Maple ') },
      ps2a: { names: ['PS 2 Aspen'] },
    });
    const names = async (query: string): Promise<string[]> =>
      (await searchSchools(query, 'ny', split)).map((school) => school.name);
    // The school asked for comes before PS 10 and PS 20, whose names only go on from it.
    const one = await names('P.S. 1');
    assert.deepEqual(one.slice(0, 3), ['PS 1 Aspen', 'PS 1 Birch', 'PS 10 Maple a']);
    assert.equal(one.length, 8);
    const two = await names('PS 2');
    assert.deepEqual(two.slice(0, 3), ['PS 2', 'PS 2 Aspen', 'PS 20 Maple a']);
    assert.equal((await names('ps')).length, 8);
    assert.deepEqual(await names('PS 1 Birch'), ['PS 1 Birch']);
    assert.deepEqual(await names('PS 3'), []);
  });

  it("never answers a list's heading as a school", async () => {
    const split = lists({ sc: { names: ['Schoolhouse Lane'] } });
    const found = await searchSchools('school', 'ny', split);
    assert.deepEqual(
      found.map((school) => school.name),
      ['Schoolhouse Lane'],
    );
  });

  it('reads no more lists than it needs, and never more than 12', async () => {
    const read: string[] = [];
    const letters = 'ABCDEFGHIJKLMNOPQRST'.split('');
    const split = lists(
      {
        li: { longer: ['LIA', 'LIB', 'LIC'] },
        lia: { names: many('Lia') },
        // The same school twice, as a name with "The" can be, is one school.
        lib: { names: ['Liaa', 'Liab', 'Libby'] },
        lic: { names: many('Lic') },
        ma: { longer: letters.map((letter) => `MA${letter}`) },
        ...Object.fromEntries(letters.map((letter) => [`ma${letter.toLowerCase()}`, {}])),
      },
      read,
    );
    const found = await searchSchools('Li', 'ny', split);
    assert.equal(found.length, 8);
    assert.deepEqual(read.splice(0), ['li', 'lia', 'lib', 'lic']);
    await searchSchools('Lia', 'ny', split);
    assert.deepEqual(read.splice(0), ['li', 'lia']);
    await searchSchools('Ma', 'ny', split);
    assert.equal(read.length, 12);
  });

  it('says it cannot answer when a file cannot be read, never that there is no school', async () => {
    const url = new URL('https://api.test/v1/search?q=holly&state=ca');
    const failing =
      (part: string, fail: () => Promise<Response>): typeof fetcher =>
      (file) =>
        file.includes(part) ? fail() : fetcher(file);
    const status = (code: number) => (): Promise<Response> =>
      Promise.resolve(new Response('busy', { status: code }));
    for (const broken of [
      failing('/names/ho.txt', status(503)),
      failing('/names/hol.txt', status(429)),
      failing('/ids/', status(503)),
      failing('/names/', () => Promise.reject(new TypeError('no connection'))),
    ]) {
      const answer = await search(url, broken);
      assert.equal(answer.status, 503);
      assert.equal(answer.headers.get('Cache-Control'), 'no-store');
      assert.equal(answer.headers.get('Access-Control-Allow-Origin'), '*');
      const body = (await answer.json()) as { error: string; results?: unknown };
      assert.equal(body.error, 'unavailable');
      assert.equal(body.results, undefined);
    }
    // No list for these letters is an answer: no school's name starts with them.
    const none = await search(new URL('https://api.test/v1/search?q=zz&state=ca'), fetcher);
    assert.equal(none.status, 200);
    assert.deepEqual(((await none.json()) as { results: unknown[] }).results, []);
  });
});

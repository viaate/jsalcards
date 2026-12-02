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
});

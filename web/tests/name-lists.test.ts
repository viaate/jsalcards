// @vitest-environment node
/**
 * What the lists of schools by name (src/pages/site-files.ts nameLists) say of today, on every kind
 * of day, and how a state's page leads to them and to /ask. Every school here is made up.
 */
import { describe, expect, it } from 'vitest';

import { buildPages } from '../src/pages/build';
import type { RawInputs } from '../src/pages/build';
import { NAME_LIST_BYTES } from '../src/pages/site-files';
import { ASK } from '../src/pages/slug';
import { madeInputs } from './fixtures/made-up';
import type { MadeRow, World } from './fixtures/made-up';

const { problems } = (await import(
  /* @vite-ignore */ new URL('../scripts/check-copy.mjs', import.meta.url).pathname
)) as { problems: (text: string) => string[] };

const WORLD: World = {
  districts: [
    { id: '2000001', name: 'Alder Valley' },
    { id: '2900003', name: 'Cedar Falls' },
  ],
  schools: [
    { name: 'Alder Valley High', district: 0 },
    { name: 'Alder Valley Elementary', district: 0 },
    { name: 'The Alder School', district: null },
    { name: 'Birch High', district: 0 },
    { name: 'Cedar Falls High', district: 1 },
  ],
};
const MORNING = '2026-12-01T12:10:00Z';
const TODAY = '2026-12-01';
const LIMIT = 'Some closings can be missing, so check with the school.';
const CHANCE = 'Each school’s page has its chance of a snow day.';
const UNREAD =
  'This list can’t say what is posted right now. The latest is on the live map: https://snowlightmap.com/';

interface Built {
  readonly files: ReadonlyMap<string, string>;
  /** Every address a change of the site is told of, by its last change. */
  readonly record: string;
}
function build(
  at: string,
  days: Readonly<Record<string, readonly MadeRow[]>>,
  change: (inputs: RawInputs) => RawInputs = (inputs) => inputs,
  world = WORLD,
): Built {
  const files = new Map<string, string>();
  buildPages(change(madeInputs(world, at, days)), (file, text) => files.set(file, text));
  const told = [...files].filter(([file]) => /^sitemap|changes|indexnow/iu.test(file));
  return { files, record: told.map(([file, text]) => `${file}\n${text}`).join('\n') };
}
const list = ({ files }: Built, key = 'al'): string[] =>
  (files.get(`schools/ks/names/${key}.txt`) ?? '')
    .replace(/\u00a0/gu, ' ')
    .split('\n')
    .slice(0, -1);

describe('a list of schools by name says when it was made and what is posted', () => {
  it('nothing: none of its schools, for that day', () => {
    const [first, posted, chance, ...rows] = list(build(MORNING, {}));
    expect(first).toMatch(/^Schools in Kansas whose names start with AL\. Each line: name \| /u);
    expect(posted).toBe(
      `As of Tue, Dec 1, 6:00 AM CST: none of the 3 schools in Kansas whose names start with AL has a closing, delay or remote day posted for Tue, Dec 1. ${LIMIT}`,
    );
    expect(chance).toBe(CHANCE);
    expect(rows).toHaveLength(3);
    for (const row of rows)
      expect(row).toMatch(/ \| https:\/\/snowlightmap\.com\/schools\/ks\/[^ |]+\/$/u);
    // The word rule, without the state, the letters and the time, which are no words of ours.
    const own = `${posted ?? ''} ${chance ?? ''}`.replace('in Kansas whose', 'whose');
    expect(problems(own.replace('with AL has', 'has').replace(' AM CST', ''))).toEqual([]);
  });

  it('one closing: how many, and it stands at the end of the school’s own line, after its page', () => {
    const built = build(MORNING, { [TODAY]: [{ school: 0, status: 0, reason: 0 }] });
    const [, posted, , ...rows] = list(built);
    expect(posted).toBe(
      `As of Tue, Dec 1, 6:00 AM CST: 1 of the 3 schools in Kansas whose names start with AL has a closing or another change posted. It is at the end of the school’s line, with its day. The other schools have nothing posted for Tue, Dec 1. ${LIMIT}`,
    );
    const row = rows.find((line) => line.startsWith('Alder Valley High | ')) ?? '';
    // The page is the fifth part still, as older readers of these lists take it.
    expect(row.split(' | ')[4]).toMatch(/^https:\/\/snowlightmap\.com\/schools\/ks\//u);
    expect(row.split(' | ')[5]).toMatch(/^Closed Tue, Dec 1 · Winter storm/u);
    expect(rows.filter((line) => line.split(' | ').length === 5)).toHaveLength(2);
    // The next list has nobody closed, and says so of its own school alone.
    expect(list(built, 'bi')[1]).toBe(
      `As of Tue, Dec 1, 6:00 AM CST: the one school in Kansas whose name starts with BI has no closing, delay or remote day posted for Tue, Dec 1. ${LIMIT}`,
    );
    const alone = build(MORNING, { [TODAY]: [{ school: 3, status: 0 }] });
    expect(list(alone, 'bi')[1]).toContain(
      ': the one school in Kansas whose name starts with BI has a closing or another change posted. It is at the end of the school’s line, with its day. Some',
    );
  });

  it('the evening before: the next day, and a day that is over is not said of anybody', () => {
    const evening = '2026-12-02T00:10:00Z';
    const [, quiet] = list(build(evening, { [TODAY]: [{ school: 0, status: 0 }] }));
    expect(quiet).toMatch(/none of the 3 schools .* posted for Wed, Dec 2\./u);
    const [, posted, , ...rows] = list(
      build(evening, { '2026-12-02': [{ school: 0, status: 1, shift: 120 }] }),
    );
    expect(posted).toContain('1 of the 3 schools');
    expect(rows.join('\n')).toContain('/ | Delayed start Wed, Dec 2');
    expect(rows.join('\n')).not.toMatch(/ \| (?:Closed|Delayed start) Tue/u);
  });

  it('a weekend and a break: when the next chance shows', () => {
    const off = { state: 'no_threat' };
    const none = (inputs: RawInputs): RawInputs => {
      const file = structuredClone(inputs.predictions) as {
        districts: { days: unknown[] }[];
        outlooks: unknown[];
      };
      for (const district of file.districts) district.days = [off, off];
      file.outlooks = [off, off];
      return { ...inputs, predictions: file };
    };
    const [, saturday, sunday] = list(build('2026-12-05T18:10:00Z', {}, none));
    expect(saturday).toContain('posted for Mon, Dec 7.');
    expect(sunday).toBe('Monday’s chance of no school shows up here on Sunday.');
    const [, , back] = list(build('2026-12-28T18:10:00Z', {}, none));
    expect(back).toBe('Most schools are on winter break. Snow day chances are back Sunday, Jan 3.');
  });

  it('closings that could not be read: says so, and never that nothing is posted', () => {
    const built = build(MORNING, {}, (inputs) => ({ ...inputs, closings: null }));
    const [, posted, chance] = list(built);
    // Not on the school's page either: it was made with the same files.
    expect(posted).toBe(UNREAD);
    expect(problems(UNREAD)).toEqual([]);
    expect(chance).toBe(CHANCE);
    expect(list(built).join('\n')).not.toMatch(/none of|posted for/u);
  });

  it('chances that are not known: speaks of none, and of no closings, whose days they tell', () => {
    const built = build(MORNING, {}, (inputs) => ({ ...inputs, predictions: null }));
    const [, posted, ...rows] = list(built);
    expect(posted).toBe(UNREAD);
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row).toContain(' | https://snowlightmap.com/schools/ks/');
  });
});

describe('a storm', () => {
  // Names enough for lists near the size they are split at.
  const many: World = {
    districts: [{ id: '2000001', name: 'Alder Valley' }],
    schools: Array.from({ length: 260 }, (_, i) => ({
      name: `Ma${String.fromCharCode(97 + (i % 26))}le Number ${String(i)} Elementary`,
      district: 0,
    })),
  };
  const storm = { [TODAY]: many.schools.map((_, school) => ({ school, status: 0 as const })) };
  const half = { [TODAY]: storm[TODAY].slice(0, 100) };
  const lists = ({ files }: Built): string[] =>
    [...files.keys()].filter((file) => /\/names\/\w{2,}\.txt$/u.test(file)).sort();

  it('makes no list and takes none away, so an address somebody has stays', () => {
    const quiet = build(MORNING, {}, undefined, many);
    const closed = build(MORNING, storm, undefined, many);
    expect(lists(closed)).toEqual(lists(quiet));
    expect(lists(quiet).length).toBeGreaterThan(1);
    // The lists that point to longer ones speak for all of those.
    const top = quiet.files.get('schools/ks/names/ma.txt') ?? '';
    expect(top).toContain('none of the 260 schools in Kansas whose names start with MA has');
    expect(closed.files.get('schools/ks/names/ma.txt')).toContain('260 of the 260 schools');
    for (const file of lists(quiet))
      expect((quiet.files.get(file) ?? '').length, file).toBeLessThan(NAME_LIST_BYTES + 500);
  });

  it('splits no list for a storm’s words, though they take it over the size', () => {
    const near: World = { ...many, schools: many.schools.slice(0, 100) };
    const quiet = build(MORNING, {}, undefined, near);
    const closed = build(MORNING, half, undefined, near);
    const [only, ...more] = lists(quiet);
    expect([only, more]).toEqual(['schools/ks/names/ma.txt', []]);
    expect(lists(closed)).toEqual([only]);
    const size = ({ files }: Built): number =>
      new TextEncoder().encode(files.get(only ?? '')).length;
    expect(size(quiet)).toBeLessThan(NAME_LIST_BYTES);
    expect(size(closed)).toBeGreaterThan(NAME_LIST_BYTES);
  });

  it('names no other schools where every one has something', () => {
    const [, posted] = list(build(MORNING, storm, undefined, many), 'maa');
    expect(posted).toMatch(
      /: 10 of the 10 schools .* It is at the end of the school’s line, with its day\. Some closings/u,
    );
  });

  it('is told to nobody by these lists: no sitemap and no record of changes names one', () => {
    expect(build(MORNING, storm, undefined, many).record).not.toContain('/names/');
  });
});

describe('a state’s page, which lists districts', () => {
  const page = (): string => build(MORNING, {}).files.get('schools/ks/index.html') ?? '';
  const words = (html: string): string => html.replace(/<[^>]+>/gu, '').replace(/&amp;/gu, '&');

  it('says near its top how to ask about one school in it, under the button, before any list', () => {
    const html = page();
    const at = html.indexOf('Ask about one school in Kansas');
    expect(at).toBeGreaterThan(html.indexOf('Show my area'));
    expect(at).toBeLessThan(html.indexOf('<details>'));
    expect(words(html)).toContain(
      `Ask about one school in Kansas. Put its name at the end of this address: ${ASK}?state=ks&q= with a plus sign for each space. Or open the list with the first two letters of its name.`,
    );
    expect(html).toContain(`href="${ASK}?state=ks" rel=nofollow`);
  });

  it('has one address with a school of the state in it, as a link that works: a high school, where it has one', () => {
    const { files } = build(MORNING, {});
    const example = `${ASK}?state=ks&q=Alder+Valley+High+Exampleton`;
    expect(files.get('schools/ks/index.html')).toContain(
      `For example: <a class=ask href="${example.replace('&', '&amp;')}" rel=nofollow>${example.replace('&', '&amp;')}</a>`,
    );
  });

  it('links every one of the state’s lists by name, and none that is not there', () => {
    const { files } = build(MORNING, {});
    const linked = [...page().matchAll(/href=\/(schools\/ks\/names\/[\w-]+\.txt)/gu)].map(
      ([, file]) => file ?? '',
    );
    expect(linked).toEqual([
      'schools/ks/names/a.txt',
      'schools/ks/names/b.txt',
      'schools/ks/names/t.txt',
      'schools/ks/names/al.txt',
      'schools/ks/names/bi.txt',
      'schools/ks/names/th.txt',
    ]);
    for (const file of linked) expect(files.has(file), file).toBe(true);
  });

  it('has the few lists by one letter before what is posted, so its first links lead everywhere', () => {
    const { files } = build(MORNING, { [TODAY]: [{ school: 0, status: 0 }] });
    const html = files.get('schools/ks/index.html') ?? '';
    const at = html.indexOf('/schools/ks/names/a.txt');
    expect(at).toBeGreaterThan(html.indexOf('Ask about one school in Kansas'));
    expect(at).toBeLessThan(html.indexOf('/districts/ks/'));
    expect(html.indexOf('/schools/ks/names/al.txt')).toBeGreaterThan(
      html.indexOf('/districts/ks/'),
    );
  });

  it('links the letters of a name without its “The” too', () => {
    const { files } = build(MORNING, {}, undefined, {
      ...WORLD,
      schools: [
        { name: 'The Grove School', district: null },
        { name: 'Birch High', district: 0 },
      ],
    });
    for (const key of ['bi', 'gr', 'th']) {
      expect(files.get('schools/ks/index.html')).toContain(`href=/schools/ks/names/${key}.txt>`);
      expect(files.has(`schools/ks/names/${key}.txt`), key).toBe(true);
    }
  });
});

describe('a list by one letter', () => {
  /** Every address a list names, as a file of the build. */
  const named = (text: string): string[] =>
    [...text.matchAll(/https:\/\/snowlightmap\.com\/(\S+)$/gmu)].map(([, path]) =>
      (path ?? '').replace(/\/$/u, '/index.html'),
    );
  /** All that the lists by one letter lead to, in one step or, by a list they name, in two. */
  const reached = (files: ReadonlyMap<string, string>): Set<string> => {
    const all = new Set<string>();
    const open = [...files.keys()].filter((file) => /\/names\/[a-z0-9]\.txt$/u.test(file));
    for (const file of open) {
      const text = files.get(file);
      if (text === undefined) throw new Error(`a list names ${file}, which is not there`);
      for (const next of named(text)) {
        if (all.has(next)) continue;
        all.add(next);
        if (next.endsWith('.txt')) open.push(next);
      }
    }
    return all;
  };

  it('has the lists of its schools by two letters, then its districts with their pages', () => {
    expect(list(build(MORNING, {}), 'a')).toEqual([
      'Schools and districts in Kansas whose names start with A. Each line: the next letter and the list with those names, or a name | its page',
      'What is posted is on each page, not in this list.',
      'AL schools: https://snowlightmap.com/schools/ks/names/al.txt',
      'Alder Valley | https://snowlightmap.com/districts/ks/alder-valley-2000001/',
    ]);
    // Of no district, and of a school that is also looked for without its "The".
    expect(list(build(MORNING, {}), 't').slice(2)).toEqual([
      'TH schools: https://snowlightmap.com/schools/ks/names/th.txt',
    ]);
  });

  it('says the same whatever is posted, so that no copy of it is old', () => {
    const day = build(MORNING, { [TODAY]: [{ school: 0, status: 0 }] });
    expect(list(day, 'a')).toEqual(list(build(MORNING, {}), 'a'));
  });

  it('leads to every school and every district, also one named with a single letter', () => {
    const world: World = {
      districts: [
        { id: '2000001', name: 'The Alder Valley' },
        { id: '2000002', name: 'X' },
      ],
      schools: [
        { name: 'Alder Valley High', district: 0 },
        { name: 'Q', district: 1 },
        { name: 'Q', district: null },
        { name: '4 Rivers', district: 1 },
      ],
    };
    const { files } = build(MORNING, {}, undefined, world);
    const pages = [...files.keys()].filter((file) =>
      /^(?:schools|districts)\/ks\/[^/]+-\w+\/index\.html$/u.test(file),
    );
    expect(pages).toHaveLength(6);
    const all = reached(files);
    for (const file of pages) expect(all.has(file), file).toBe(true);
    // Under both of the letters it is looked for by.
    for (const key of ['a', 't'])
      expect(list({ files, record: '' }, key).join('\n')).toContain('The Alder Valley |');
  });

  it('has its districts in lists of their own where they are too many for it', () => {
    const letters = 'abcdefghij';
    const world: World = {
      districts: Array.from({ length: 200 }, (_, i) => ({
        id: String(2_000_001 + i),
        name: `M${letters[i % 10] ?? ''}dbrook Consolidated Schools ${String(i)}`,
      })),
      schools: Array.from({ length: 200 }, (_, i) => ({
        name: `B${letters[i % 10] ?? ''}rch High ${String(i)}`,
        district: i,
      })),
    };
    const { files } = build(MORNING, {}, undefined, world);
    const [, , ...lines] = list({ files, record: '' }, 'm');
    expect(lines).toHaveLength(10);
    expect(lines[0]).toBe(
      'MA districts: https://snowlightmap.com/schools/ks/names/ma-districts.txt',
    );
    const [first, second, ...rows] = list({ files, record: '' }, 'ma-districts');
    expect(first).toBe('Districts in Kansas whose names start with MA. Each line: name | page');
    expect(second).toBe('What is posted is on each page, not in this list.');
    expect(rows).toHaveLength(20);
    const all = reached(files);
    for (const [file, text] of files) {
      if (file.startsWith('districts/ks/')) expect(all.has(file), file).toBe(true);
      if (file.includes('/names/'))
        expect(new TextEncoder().encode(text).length, file).toBeLessThanOrEqual(NAME_LIST_BYTES);
    }
  });
});

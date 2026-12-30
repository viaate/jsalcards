/**
 * The states where a school's and a district's page is its one address (src/one-address.ts): their
 * pages are of the new kind, every other state's as before, and nothing else a build writes knows of
 * it. The pages are the made-up ones of tests/fixtures/school-pages.ts; e2e/school-pages.spec.ts
 * opens both kinds in a browser.
 */
import { describe, expect, it } from 'vitest';

import { ONE_ADDRESS_STATES, addressStates, addressWord, oneAddress } from '../src/one-address';
import type { AddressStates } from '../src/one-address';
import { buildPages } from '../src/pages/build';
import type { PagesSummary } from '../src/pages/build';
import { STATES } from '../src/search/states';
import {
  NO_FIXES,
  SHAWNEE_MISSION_EAST,
  closings,
  detailsIndex,
  meta,
  points,
  predictions,
  shard,
} from './fixtures/school-pages';

const MAP = '/assets/p/abc123.js';
const LIVE = '/pages/abcd1234.js';

/** The site's files and the build's own count of them, with its map on the pages of `addresses`. */
function built(addresses?: AddressStates): { files: Map<string, string>; summary: PagesSummary } {
  const files = new Map<string, string>();
  const summary = buildPages(
    {
      meta: meta(),
      detailsIndex: detailsIndex(),
      shard: () => shard(),
      points: new Uint8Array(points()).buffer,
      fixes: NO_FIXES,
      alike: [],
      standing: null,
      closings: closings('2026-12-01T11:50:00Z', {
        '2026-12-01': [{ school: SHAWNEE_MISSION_EAST, status: 0, reason: 0, ago: 40 }],
      }),
      predictions: predictions(
        '2026-12-01T11:30:00Z',
        ['2026-12-01', '2026-12-02'],
        [0.62, 0.2, 0.3, 0.1],
      ),
      builtAt: new Date('2026-12-01T12:00:00Z'),
      css: '/pages/abc.css',
      live: LIVE,
      map: MAP,
      ...(addresses === undefined ? {} : { addresses }),
    },
    (file, text) => files.set(file, text),
  );
  return { files, summary };
}

/** A school's or a district's own page, by its file: its kind and its state. */
const PLACE = /^(schools|districts)\/([a-z]{2})\/[^/]+-\w+\/index\.html$/u;
const isIn = (file: string, state: string): boolean => PLACE.exec(file)?.[2] === state;

describe('the states with one address', () => {
  it('are what the one list says, whatever it says: emptied in a hurry, no test stands in the way', () => {
    const codes = STATES.map(([code]) => code.toLowerCase());
    if (ONE_ADDRESS_STATES !== 'all')
      for (const state of ONE_ADDRESS_STATES) expect(codes, state).toContain(state);
    const four = ['nc', 'tn', 'al', 'oh'];
    for (const state of ['NC', 'tn', 'AL', 'oh']) expect(oneAddress(state, four), state).toBe(true);
    for (const state of ['ks', 'MO', 'sc', 'nc,tn', ''])
      expect(oneAddress(state, four), state).toBe(false);
    for (const state of [...four, '']) expect(oneAddress(state, []), state).toBe(false);
    expect(oneAddress('ks', 'all')).toBe(true);
    for (const states of [ONE_ADDRESS_STATES, 'all', []] as const)
      expect(addressStates(addressWord(states))).toEqual(states);
  });

  it('are the only ones whose pages change: every other file is the same to the byte', () => {
    const none = built([]);
    const kansas = built(['ks']);
    expect([...kansas.files.keys()]).toEqual([...none.files.keys()]);
    const changed = [...kansas.files].filter(([file, text]) => none.files.get(file) !== text);
    const places = [...kansas.files.keys()].filter((file) => isIn(file, 'ks'));
    expect(changed.map(([file]) => file).sort()).toEqual(places.sort());
    expect(places.length).toBeGreaterThan(2);
    // Told no states, the build goes by the list itself.
    expect(built().files).toEqual(built(ONE_ADDRESS_STATES).files);
  });

  it('are counted by the build, and all by “all”', () => {
    const count = (addresses: AddressStates): [number, number] => {
      const { summary } = built(addresses);
      return [summary.oneAddress, summary.sentOn];
    };
    const places = [...built([]).files.keys()].filter((file) => PLACE.test(file));
    const kansas = places.filter((file) => isIn(file, 'ks')).length;
    expect(count([])).toEqual([0, places.length]);
    expect(count(['ks'])).toEqual([kansas, places.length - kansas]);
    expect(count('all')).toEqual([places.length, 0]);
  });
});

describe('a page that is its place’s one address', () => {
  const { files } = built(['ks']);
  const own = [...files].filter(([file]) => isIn(file, 'ks'));
  const others = [...files].filter(([file]) => PLACE.test(file) && !isIn(file, 'ks'));

  it('asks nothing of who reads it, sends nobody on, and names no other address of its own', () => {
    for (const [file, html] of own) {
      const scripts = [...html.matchAll(/<script([^>]*)>(.*?)<\/script>/gu)].filter(
        ([, attributes]) => attributes !== ' type="application/ld+json"',
      );
      expect(
        scripts.map(([whole]) => whole),
        file,
      ).toEqual([`<script src=${MAP} defer></script>`]);
      expect(html, file).not.toMatch(/http-equiv|\/\?(?:school|district)=|navigator|location/u);
      // Its words, its title and its address are those of the page before.
      const before = built([]).files.get(file) ?? '';
      const titled = (page: string): unknown => [
        /<title>.*?<\/title><meta name=description[^>]*><link rel=canonical[^>]*>/u.exec(page)?.[0],
        /<script type="application\/ld\+json">.*?<\/script>/u.exec(page)?.[0],
        // But the link that leads on to the map, alone in its line or first in it.
        /<main.*<\/main>/u
          .exec(page)?.[0]
          ?.replace(/<a href="\/\?[^<]*<\/a>(?: · )?/u, '')
          .replace('<p></p>', ''),
      ];
      expect(titled(html), file).toEqual(titled(before));
      expect(html, file).toContain(
        '<meta property="og:image" content="https://snowlightmap.com/share-card.v2.png">',
      );
    }
  });

  it('is what every list of ours leads to, never the address by id', () => {
    const lists = [...files].filter(([file]) => !PLACE.test(file));
    for (const [file, text] of lists)
      for (const [link] of text.matchAll(/\/\?(?:school|district)=[\w<>-]*/gu))
        // The guide for tools says how an address by id is made; it names no school.
        expect([file, link]).toEqual(['llms.txt', expect.stringMatching(/=<|=$/u)]);
  });

  it('elsewhere is the page it was: a script that sends a person on, and its live refresh', () => {
    expect(others.length).toBeGreaterThan(1);
    for (const [file, html] of others) {
      expect(html, file).toMatch(/location\.replace\("\/\?(?:school|district)=\w+"\)/u);
      expect(html, file).not.toContain(MAP);
      expect(html, file).not.toContain('og:image');
      if (file.startsWith('schools/')) expect(html, file).toContain(LIVE);
    }
  });
});

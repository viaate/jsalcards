/** Names as people say them (said.ts), and the finder's own part of the rule. Made-up schools. */
import { describe, expect, it } from 'vitest';

import { entryOf, linesUnder, packFind, stampOfFind, wordFile, wordsOf } from '../find-format';
import type { Listed } from '../find-format';
import { bucketOf, lettersFile } from '../find-format';
import { oneEdit } from '../one-edit';
import { costOf, isWhole, placeKeys, readName, readSaid, stateNamed } from '../said';

interface Place {
  readonly city?: string;
  readonly district?: string;
  readonly state?: string;
  readonly grades?: readonly [number, number];
  readonly isDistrict?: boolean;
}

/** How far `said` is from a school or district called `name`. */
function cost(said: string, name: string, place: Place = {}): number | null {
  const { city = '', district = '', state = 'MI', grades, isDistrict = false } = place;
  return costOf(readSaid(said), {
    ...readName(name, isDistrict),
    isDistrict,
    state,
    joined: [],
    city: placeKeys(city),
    district: placeKeys(district),
    low: grades?.[0] ?? null,
    high: grades?.[1] ?? null,
  });
}
const PINE = { city: 'Pine Hollow', district: 'Pine Hollow Area Schools' };

describe('one school by its many names', () => {
  it.each([
    ['Wrenwood High School', 'Wrenwood High'],
    ['wrenwood hs', 'Wrenwood High School'],
    ['Wrenwood Senior High School', 'WRENWOOD H S'],
    ['the Wrenwood School', 'Wrenwood School'],
    ['Wrenwood Junior High', 'WRENWOOD J H'],
    ['St. Quenby', 'Saint Quenby School'],
    ['Mt Quenby Elementary', 'Mount Quenby Elem'],
    ['P.S. 987', 'PS 987'],
    ['Quenby & Wrenwood Academy', 'Quenby and Wrenwood Academy'],
    ["O'Quenby High", 'O Quenby High School'],
    ['Sao Quenby School', 'São Quenby School'],
    ['Wrenwood High School Pine Hollow', 'Wrenwood High School'],
    ['wrenwood hs pine hollow mi', 'Wrenwood High School'],
    ['Wrenwood High School, Pine Hollow, Michigan 49999', 'Wrenwood High School'],
  ])('%j is %j', (said, name) => {
    expect(cost(said, name, PINE)).toBe(0);
  });

  it.each([
    ['Wrenwood', 'Wrenwood Charter School'],
    ['PS 987', 'PS 987 Quenby Wrenwood'],
    ['Wrenwoods School', 'Wrenwood School'],
    ['Wrenwood High School', 'Wrenwood High School - 01'],
  ])('%j is near %j', (said, name) => {
    expect(cost(said, name, PINE)).toBeGreaterThan(0);
    expect(cost(said, name, PINE)).toBeLessThan(5);
  });

  it('a word that was not said makes it a guess', () => {
    expect(cost('Wrenwood High', 'Quenby Wrenwood High', PINE)).toBeGreaterThanOrEqual(5);
  });
});

describe('two schools', () => {
  it.each([
    ['Wrenwood High School', 'Wrenwood Elementary School'],
    ['Wrenwood High School', 'Quenby High School'],
    ['Wrenwood High School Two Rivers', 'Wrenwood High School'],
    ['Wrenwood High School, OH', 'Wrenwood High School'],
    ['PS 987', 'PS 986'],
    ['Pine Hollow', 'Wrenwood High School'],
    ['Wrenwood School District', 'Wrenwood School'],
  ])('%j is not %j', (said, name) => {
    expect(cost(said, name, PINE)).toBeNull();
  });

  it('a name of common words alone is said by them, and is no other school of its town', () => {
    const quenby = { city: 'Quenby' };
    expect(cost('Catholic High School, Quenby, MI', 'Catholic High School', quenby)).toBe(0);
    for (const kind of ['Catholic High', 'Community', 'Charter'])
      expect(cost(`${kind} School, Quenby, MI`, 'Quenby High School', quenby)).toBeGreaterThan(4);
    expect(cost('Wrenwood Catholic School', 'Wrenwood School', quenby)).toBe(1);
  });

  it('a town is not another whose name has more words', () => {
    const lakes = { city: 'Quenby Lakes' };
    expect(cost('Wrenwood High, Quenby, MI', 'Wrenwood High', lakes)).toBeGreaterThan(4);
    expect(cost('Wrenwood High, Quenby Lakes, MI', 'Wrenwood High', lakes)).toBe(0);
    const river = { city: 'Middle River' };
    expect(cost('Wrenwood School Middle River', 'Wrenwood School', river)).toBeLessThan(5);
  });

  it('two letters said of a state are of that one', () => {
    expect(cost('Wrenwood, Union, MS', 'Wrenwood', { isDistrict: true })).toBeNull();
  });

  it('a numbered school is no district', () => {
    const district = { isDistrict: true };
    expect(cost('PS 392 Wrenwood', 'Wrenwood Schools', district)).toBeGreaterThan(9);
    expect(cost('Wrenwood School District 5', 'Wrenwood Schools', district)).toBeLessThan(5);
  });

  it('a letter at the end tells one from the next', () => {
    expect(cost('Creekside A School', 'Creekside A')).toBe(0);
    expect(cost('Creekside A School', 'Creekside B')).not.toBe(0);
  });

  it('a level that no name has is told by its grades', () => {
    expect(cost('Wrenwood High School', 'Wrenwood School', { grades: [9, 12] })).toBeLessThan(5);
    expect(cost('Wrenwood High School', 'Wrenwood School', { grades: [0, 5] })).toBeNull();
  });
});

describe('a district', () => {
  const of = { isDistrict: true };
  it.each([
    ['Wrenwood School District', 'Wrenwood'],
    ['Wrenwood Public Schools', 'Wrenwood Public School District'],
    ['Wrenwood ISD', 'Wrenwood ISD'],
  ])('%j is %j', (said, name) => {
    expect(cost(said, name, of)).toBe(0);
  });
  it('has a kind and a number that few people say', () => {
    expect(cost('Wrenwood Schools', 'Wrenwood Area School District 87', of)).toBe(1);
    expect(cost('Wrenwood Schools', 'Wrenwood Independent Community School District', of)).toBe(1);
  });
  it('is not a school of its name', () => {
    expect(cost('Wrenwood High School', 'Wrenwood Area Schools', of)).toBeNull();
  });
});

describe('a text', () => {
  it('names its state in words or by its letters, at the end or after a comma', () => {
    const states = (text: string) => readSaid(text).states.map(({ code }) => code);
    expect(states('Wrenwood High Michigan')).toEqual(['MI']);
    expect(states('Wrenwood High mi')).toEqual(['MI']);
    expect(states('Wrenwood, WV high')).toEqual(['WV']);
    expect(states('Wrenwood High West Virginia')).toEqual(['WV']);
    expect(states('Quenby in Wrenwood')).toEqual([]);
    // A middle school, until something else has said what it is.
    expect(states('Wrenwood MS')).toEqual([]);
    expect(states('Wrenwood High MS')).toEqual(['MS']);
    expect(states('Quenby High, Washington, D.C.')).toEqual(['DC']);
    // A town after the comma, and no state.
    expect(states('Wrenwood High, La Quenby, WI')).toEqual(['WI']);
    expect(states('Wrenwood High, Mt. Quenby, IL')).toEqual(['IL']);
    expect(states('Wrenwood High, LA')).toEqual(['LA']);
    expect(stateNamed('new york')).toBe('NY');
    expect(stateNamed('Ontario')).toBeNull();
  });

  it('has words that every object has too', () => {
    expect(readSaid('constructor high school').core).toEqual(['constructor']);
    expect(readName('Constructor Academy').core).toEqual(['constructor', 'academy']);
  });

  it('may be a name just as it is written, whatever its words say elsewhere', () => {
    const of = { ...readName('District of Quenby School'), isDistrict: false };
    const place = { state: 'MI', joined: [], city: ['pine'], district: [], low: null, high: null };
    const whole = (text: string) =>
      isWhole(readSaid(text), 'District of Quenby School', { ...of, ...place });
    expect(whole('District of Quenby School')).toBe(true);
    expect(whole('district of quenby school pine')).toBe(true);
    expect(whole('district of quenby school pine michigan')).toBe(true);
    expect(whole('district of quenby')).toBe(false);
  });
});

describe('one slip', () => {
  it.each([
    ['hollow', 'holow', true],
    ['hollow', 'holllow', true],
    ['hollow', 'hillow', true],
    ['hollow', 'hollwo', true],
    ['hollow', 'hollow', false],
    ['hollow', 'hilliw', false],
    ['hollow', 'holl', false],
  ])('%s, %s: %s', (a, b, is) => {
    expect(oneEdit(a, b)).toBe(is);
    expect(oneEdit(b, a)).toBe(is);
  });
});

describe('the finder’s files', () => {
  const school = (id: string, position: number, name: string, city: string | null, state = 'MI') =>
    ({
      ...{ id, position, name, city, state, grades: '9–12', low: 9, high: 12 },
      ...{ district: 0, districtName: 'Pine Hollow Area Schools', first: null, schools: null },
    }) satisfies Listed;
  const STAMP = { generated_on: '2026-10-14', schools: 4, districts: 1 };
  const files = packFind(
    [
      school('269999000001', 0, 'Wrenwood High School', 'Pine Hollow'),
      school('269999000002', 1, 'Wren Wood High School', 'Two Rivers'),
      school('269999000003', 2, 'Wrenwood High School', null, 'OH'),
      school('Z9999901', 3, 'Saint Academy', 'Pine Hollow'),
      {
        ...school('2699990', 0, 'Pine Hollow Area Schools', null),
        ...{ grades: null, low: null, high: null, district: null, districtName: null },
        ...{ first: 0, schools: 3 },
      },
    ],
    STAMP,
  );
  const under = (key: string, state: string | null = null, must: string[] = []) => {
    const out: string[] = [];
    linesUnder(files.get(wordFile(bucketOf(key))) ?? '', key, state, must, (line, inState) => {
      out.push(entryOf(line, inState).id);
    });
    return out.sort();
  };

  it('have each school under the words of its name', () => {
    // "Wren Wood" too, as others write it in one.
    expect(under('wrenwood')).toEqual(['269999000001', '269999000002', '269999000003']);
    expect(under('wrenwood', 'OH')).toEqual(['269999000003']);
    expect(under('wrenwood', null, ['hollow'])).toHaveLength(3);
    expect(under('wrenwood', null, ['river'])).toEqual(['269999000002']);
    expect(under('nobody')).toEqual([]);
  });

  it('are gone through from one line that has the longest word to the next, and no further', () => {
    // "wood" by its own section, in a file with others before and after it.
    const text = [
      ...['1', '@fern', '#MI', 'fern oak', '@wood', '#MI', 'wood oak', 'wood river oak'],
      ...['#OH', 'wood river', 'oak wood', '@zorn', '#MI', 'zorn river oak', ''],
    ].join('\n');
    const found = (state: string | null, must: string[]): string[] => {
      const lines: string[] = [];
      linesUnder(text, 'wood', state, must, (line, inState) => lines.push(`${line} ${inState}`));
      return lines;
    };
    expect(found(null, ['wood'])).toEqual([
      ...['wood oak MI', 'wood river oak MI', 'wood river OH', 'oak wood OH'],
    ]);
    expect(found('OH', [])).toEqual(['wood river OH', 'oak wood OH']);
    expect(found(null, ['wood', 'river'])).toEqual(['wood river oak MI', 'wood river OH']);
    expect(found(null, ['oak', 'river'])).toEqual(['wood river oak MI']);
    expect(found('OH', ['oak', 'river'])).toEqual([]);
    const letters = (key: string): number => linesUnder(text, key, null, [], () => undefined);
    // To the end of its own section, or through all of it where there is none.
    expect(letters('wood')).toBe(text.indexOf('@zorn'));
    expect(letters('nobody')).toBe(text.length);
  });

  it('give back all that an answer says', () => {
    linesUnder(files.get(wordFile(bucketOf('hollow'))) ?? '', 'hollow', 'MI', [], (line, state) => {
      const entry = entryOf(line, state);
      // A name of common words alone is here too, by its town.
      if (entry.id !== 'Z9999901')
        expect(entry).toMatchObject({
          ...{ id: '2699990', isDistrict: true, name: 'Pine Hollow Area Schools', town: null },
          ...{ state: 'MI', grades: null, districtPosition: 0, first: 0, schools: 3 },
          // Pine Hollow is in its name already.
          towns: '2 river',
        });
    });
    linesUnder(files.get(wordFile(bucketOf('wood'))) ?? '', 'wood', null, [], (line, state) => {
      expect(entryOf(line, state)).toMatchObject({
        ...{ id: '269999000002', isDistrict: false, position: 1, town: 'Two Rivers' },
        ...{ grades: '9–12', low: 9, high: 12, districtPosition: 0, first: 1, schools: 1 },
        towns: '',
      });
    });
  });

  it('name their directory, and have every word for a slip in it', () => {
    for (const [name, text] of files)
      if (name.startsWith('w')) expect(stampOfFind(text)).toEqual(STAMP);
    expect(stampOfFind('9\t2026-10-14\t4\t1\n')).toBeNull();
    const words: [string, number][] = [];
    for (const length of [7, 8, 9])
      wordsOf(files.get(lettersFile('wrenwood')) ?? '', length, (word, count) =>
        words.push([word, count]),
      );
    expect(words).toEqual([['wrenwood', 2]]);
  });

  it('have the short words too: what is in none of them is no name’s and no town’s', () => {
    const words: string[] = [];
    for (const name of new Set(['w', 't', 'p'].map(lettersFile)))
      for (const length of [2, 3])
        wordsOf(files.get(name) ?? '', length, (word) => words.push(word));
    expect(words).toContain('two');
  });
});

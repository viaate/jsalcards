/**
 * A district said with a town that its schools stand in: most of the big ones have many towns, and
 * none of them is in the name. The names are made up.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { packFind, type Listed } from '../../web/src/search/find-format.ts';
import { find } from '../src/finder.ts';

type District = readonly [name: string, state: string, towns: readonly string[]];
/** Many schools in a town, as the biggest of its name has. */
const many = (town: string, count: number): string[] => Array<string>(count).fill(town);
const DISTRICTS: readonly District[] = [
  [
    'Wrenwood County',
    'KY',
    [...many('Quenby', 80), 'Two Rivers', 'St. Bellmoor', 'Mount Larkholt'],
  ],
  // The same name in other states, in one with a town that is called as the big one is.
  ['Wrenwood County', 'GA', ['Quenby', 'Pine Hollow']],
  ['Wrenwood County', 'AL', ['Oak Glen', 'West Quenby']],
  // Two whose towns are called alike and are of a size.
  ['Mill Fork County', 'GA', many('Millmoor', 6)],
  ['Mill Fork County Schools', 'WV', ['Millmoor']],
  // Each has a school in the town of the other.
  ['Cedarmoor ISD', 'TX', ['Cedarmoor', 'Star Lake']],
  ['Star Lake ISD', 'TX', ['Star Lake', 'Cedarmoor']],
  // One school, which is called what its district is.
  ['Tall Pine Academy', 'OH', ['Fernmoor']],
  // One of three schools stands in the next state.
  ['Friday Hollow County', 'WI', ['Friday Hollow', 'Ashmoor']],
  // A county that is listed without the word, as in some states, and one that is not.
  ['Larkfen', 'FL', ['Pine Hollow']],
  ['Larkfen Unified', 'CA', ['Oak Glen', 'Fernfen']],
  // A district called by a town, of which a school stands in another.
  ['Fernfen Elementary', 'CA', ['Fernfen']],
];
type School = readonly [name: string, town: string, state: string, district: number | null];
const NAMED: readonly School[] = [
  ['Wrenwood County High School', 'Quenby', 'GA', 1],
  ['Tall Pine Academy', 'Fernmoor', 'OH', 7],
  ['Tall Pine High School', 'Two Rivers', 'KY', 0],
  ['Border School', 'Elmmoor', 'MI', 8],
  ['Wrenwood County Schools 180 Program', 'Two Rivers', 'KY', 0],
  // Private: its town is not the district's.
  ['Wrenwood Catholic School', 'Birchmoor', 'KY', null],
  ['Wrenwood Catholic School', 'Quenby', 'KY', null],
];

const none = { grades: null, low: null, high: null, first: null, schools: null };
const NCES = (position: number): string => `99999${String(position).padStart(2, '0')}`;
let place = 0;
const school = (name: string, city: string, state: string, district: number | null): Listed => ({
  ...{
    ...none,
    id: `99999${String(place).padStart(7, '0')}`,
    position: place++,
    name,
    city,
    state,
  },
  ...{ district, districtName: district === null ? null : DISTRICTS[district]![0] },
});
const schools = DISTRICTS.flatMap(([, state, towns], position) =>
  // The one school of the academy is in the other list.
  position === 7 ? [] : towns.map((city) => school(`School ${place}`, city, state, position)),
).concat(NAMED.map((each) => school(...each)));
const districts = DISTRICTS.map(([name, state], position): Listed => {
  const of = schools.filter(({ district }) => district === position);
  const own = { first: of[0]!.position, schools: of.length };
  return {
    ...{ ...none, id: NCES(position), position, name, city: null, state, ...own },
    ...{ district: null, districtName: null },
  };
});
const STAMP = { generated_on: '2026-10-14', schools: place, districts: districts.length };
const files = packFind([...schools, ...districts], STAMP);
/** As a build before this had them: a district's line ended with how many schools it has. */
const older = new Map(
  [...files].map(([name, text]) => [
    name,
    text
      .split('\n')
      .map((line) => {
        const fields = line.split('\t');
        return fields[6]?.length === 7 ? fields.slice(0, 15).join('\t') : line;
      })
      .join('\n'),
  ]),
);

/** The match and what fits alike, in its order. */
async function told(text: string, state: string | null = null, from = files): Promise<string[]> {
  const read = (name: string) => Promise.resolve(from.get(name) ?? null);
  const { match, found, alike } = await find(text, state, read);
  return [
    match,
    ...found.slice(0, alike).map(({ entry: { name, state: at } }) => `${name}, ${at}`),
  ];
}
const KENTUCKY = ['one', 'Wrenwood County, KY'];
const GEORGIA = ['one', 'Wrenwood County, GA'];

describe('a district and a town of its schools', () => {
  it('are that district, wherever the town stands in the text', async () => {
    for (const said of [
      ...['wrenwood county schools two rivers', 'Wrenwood County Schools, Two Rivers, KY'],
      ...['two rivers wrenwood county schools', 'wrenwood county public schools two rivers ky'],
      ...['wrenwood county two rivers', 'two rivers ky wrenwood county schools'],
      ...['is wrenwood county school district closed tomorrow in two rivers'],
      ...['are wrenwood county schools closed today two rivers kentucky'],
      ...['what is the chance of a snow day at wrenwood county schools in two rivers tomorrow'],
    ])
      assert.deepEqual(await told(said), KENTUCKY, said);
    assert.deepEqual(await told('wrenwood county schools two rivers', 'KY'), KENTUCKY);
  });

  it('are it by a town that is written in two ways', async () => {
    for (const said of [
      ...['wrenwood county schools st bellmoor', 'wrenwood county schools saint bellmoor'],
      ...['wrenwood county schools mt larkholt', 'wrenwood county schools mt. larkholt ky'],
    ])
      assert.deepEqual(await told(said), KENTUCKY, said);
  });

  it('tell it from those of its name elsewhere', async () => {
    const [match, ...all] = await told('wrenwood county schools');
    assert.deepEqual([match, all.length], ['several', 3]);
    assert.deepEqual(await told('wrenwood county schools oak glen'), [
      'one',
      'Wrenwood County, AL',
    ]);
    assert.deepEqual(await told('wrenwood county schools pine hollow'), GEORGIA);
  });

  it('are the one that nearly all of a town’s name mean, unless the state is said', async () => {
    for (const said of [
      ...['wrenwood county schools quenby', 'quenby wrenwood county public schools'],
      ...['wrenwood county public schools quenby ky', 'wrenwood county quenby'],
    ])
      assert.deepEqual(await told(said), KENTUCKY, said);
    for (const said of [
      'wrenwood county schools quenby ga',
      'wrenwood county quenby georgia schools',
    ])
      assert.deepEqual(await told(said), GEORGIA, said);
    assert.deepEqual(await told('wrenwood county schools quenby', 'GA'), GEORGIA);
  });

  it('are several where two of the name have a town of the name, of a size', async () => {
    assert.deepEqual(await told('mill fork county schools millmoor'), [
      ...['several', 'Mill Fork County, GA', 'Mill Fork County Schools, WV'],
    ]);
    assert.deepEqual(await told('mill fork county schools millmoor wv'), [
      ...['one', 'Mill Fork County Schools, WV'],
    ]);
  });

  it('are asked after where the town can be the name', async () => {
    assert.deepEqual(await told('cedarmoor isd star lake'), ['one', 'Cedarmoor ISD, TX']);
    // The kind stands with the name.
    assert.deepEqual(await told('star lake cedarmoor isd'), ['one', 'Cedarmoor ISD, TX']);
    const [match, ...both] = await told('star lake cedarmoor schools');
    assert.deepEqual([match, both.length], ['several', 2]);
  });

  it('are found by another kind only where the directory leaves the kind out', async () => {
    assert.deepEqual(await told('larkfen county schools pine hollow'), ['one', 'Larkfen, FL']);
    assert.notEqual((await told('larkfen county schools oak glen'))[0], 'one');
    // Another district of the county than the county's.
    for (const said of [
      ...['wrenwood city schools two rivers', 'wrenwood unified school district two rivers'],
      ...['two rivers city schools wrenwood', 'larkfen unified fernfen elementary'],
    ])
      assert.notDeepEqual(await told(said), KENTUCKY, said);
    assert.notDeepEqual(await told('larkfen unified fernfen'), ['one', 'Fernfen Elementary, CA']);
    assert.deepEqual(await told('wrenwood county unified schools two rivers'), KENTUCKY);
  });
});

describe('a district and a town that is not its own', () => {
  it('are never that district', async () => {
    for (const said of [
      ...['wrenwood county schools millmoor', 'wrenwood county schools two rivers ga'],
      ...['wrenwood county schools oak glen ky', 'wrenwood county schools birchmoor'],
      // Part of a town's name is another town, and half of two towns is none.
      ...['wrenwood county schools rivers', 'wrenwood county schools two bellmoor'],
      ...['wrenwood county schools larkholt', 'wrenwood county schools two rivers millmoor'],
    ])
      assert.notEqual((await told(said))[0], 'one', said);
    assert.notEqual((await told('wrenwood county schools two rivers', 'AL'))[0], 'one');
    assert.deepEqual(await told('wrenwood county schools west quenby'), [
      ...['one', 'Wrenwood County, AL'],
    ]);
  });

  it('are the district in the state that the school of the town is in', async () => {
    assert.deepEqual(await told('friday hollow county schools ashmoor wi'), [
      ...['one', 'Friday Hollow County, WI'],
    ]);
    assert.notEqual((await told('friday hollow county schools elmmoor wi'))[0], 'one');
  });
});

describe('a school in a town of a district', () => {
  it('is found by its own name before the district', async () => {
    for (const said of [
      ...['wrenwood county high school quenby ga', 'wrenwood county high school quenby'],
      ...['quenby wrenwood county high school', 'is wrenwood county high closed in quenby'],
    ])
      assert.deepEqual(await told(said), ['one', 'Wrenwood County High School, GA'], said);
    assert.deepEqual(await told('tall pine high school two rivers'), [
      ...['one', 'Tall Pine High School, KY'],
    ]);
    assert.notDeepEqual(await told('two rivers wrenwood county schools 180 program'), KENTUCKY);
    assert.deepEqual(await told('wrenwood catholic school quenby'), [
      ...['one', 'Wrenwood Catholic School, KY'],
    ]);
  });

  it('is the one that is meant where its district is called the same', async () => {
    for (const said of ['Tall Pine Academy, Fernmoor, OH', 'fernmoor tall pine academy'])
      assert.deepEqual(await told(said), ['one', 'Tall Pine Academy, OH'], said);
  });

  it('that is Catholic is not the district’s', async () => {
    assert.notEqual((await told('wrenwood county catholic schools two rivers'))[0], 'one');
  });
});

describe('files that are older than this code', () => {
  it('answer as they did', async () => {
    const haveTowns = [files, older].map((all) =>
      [...all.values()].join('').includes(',saint bellm'),
    );
    assert.deepEqual(haveTowns, [true, false]);
    assert.equal((await told('wrenwood county schools two rivers', null, older))[0], 'none');
    assert.equal((await told('wrenwood county schools', null, older))[0], 'several');
    assert.deepEqual(await told('wrenwood county schools ky', null, older), KENTUCKY);
  });
});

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
  ['Fernfen Elementary', 'CA', ['Fernfen', 'Fernridge']],
  // Two of one name and one town, of a size, and one of them says more of what it is.
  ['Birchfen County', 'TN', ['Elmbend', 'Elmbend', 'St. Rowan']],
  ['Birchfen County School District', 'MS', [...many('Elmbend', 4), 'St. Rowan']],
  // A county, and the district that a town of it has for itself.
  [
    'Hazelbend County Schools',
    'NC',
    ['Larkford', 'Hazelbend Lakes', 'St. Rowan', 'Thornfen', 'Ashlark', 'Three Ashlow'],
  ],
  ['Larkford City Schools', 'NC', ['Larkford']],
  // Named in part like its town.
  ['Pinefen', 'FL', ['Pinefen Lakes']],
  // Towns and a district that are called like a state.
  ['Rowanford County', 'GA', ['Nevada']],
  ['District of Alderfen Public Schools', 'GA', ['Nevada']],
  ['Alderfen (Elm) School District', 'NV', ['Ashbend']],
  ['Alderfen (Oak) School District', 'NV', ['Oakbend']],
  ['Delaware County', 'WV', ['Fernbend']],
  // The first is what "Twin Oaks Rowanfen" says, though the other has a school in Twin Oaks.
  ['Twin Oaks-Old Rowanfen Central School District', 'NY', ['Rowanfen']],
  ['Rowanfen School District', 'NY', ['Rowanfen', 'Twin Oaks']],
  // It begins with the word of a kind.
  ['Community Alderbend Academy', 'CA', ['Ashford']],
  // Academies of one name, each called by its town.
  ['Maplefen Academies', 'TX', ['Oakford']],
  // Counties listed without the word.
  ['Mossfen', 'NV', ['Birchbend']],
  ['Mossfen 01', 'SC', ['Birchford']],
  ['Mossfen District', 'UT', ['Birchdale']],
  // It has all the words of "Mossfen schools Birchbend", and more of its own.
  ['Mossfen Highland Prep Birchbend', 'NV', ['Birchbend']],
  ['Ohio Elementary District', 'AZ', ['Rowanbend']],
  // In a state that is written like "county" in short.
  ['Elderfen R-1', 'CO', ['Ashmill']],
  ['School District 27Z', 'CO', ['Ashmill']],
  // One school, and the district that is only that.
  ['Oakbend Charter District', 'CA', ['Ashford']],
  ['Zelkfen Public Schools', 'TX', ['Oakford']],
  // Others that are called by that town: another county, one of another state, and one with more words.
  ['Larkford County', 'NC', ['Ashmill']],
  ['Larkford Public Schools', 'MI', ['Larkford']],
  ['St. Rowan River Arts Institute', 'NC', ['St. Rowan']],
  // "Quenby Wrenwood" is this one as well as the counties called Wrenwood, by another town.
  ['Quenby', 'OH', ['Wrenwood', 'Quenby']],
  // Its one school is called the same, with a word for a kind of district.
  ['Zelkmoor County Academy', 'AZ', ['Ashford']],
  // Called by a town of a county and by more: the town's own, and a single school's.
  ['Thornfen-Birchlow Schools', 'NC', ['Thornfen', 'Thornfen']],
  ['Ashlark Academy', 'NC', ['Ashlark']],
  // It has one word of a town, and is not called by it.
  ['Ashlow Valley Schools', 'NC', ['Elmbend', 'Elmbend']],
  // Called by that town alone, in another state.
  ['Thornfen Schools', 'OH', ['Thornfen']],
  // The same, where the state is written like "middle school".
  ['Cedarfen County', 'MS', ['Rowanmere']],
  ['Rowanmere School District', 'MS', ['Rowanmere']],
  ['Rowanmere School District', 'WA', ['Rowanmere']],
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
  ['Larkholt High School', 'Mount Larkholt', 'KY', 0],
  ['Elmbend School', 'Elmbend', 'TN', 12],
  ['Maplefen Oakford', 'Oakford', 'TX', 25],
  // Called what its town is.
  ['Fernbend', 'Fernbend', 'WV', 21],
  ['Rivermoor Community School', 'Rivermoor', 'WV', 21],
  ['Oakbend Charter', 'Ashford', 'CA', 33],
  ['Zelkfen - West', 'Oakford', 'TX', 34],
  ['Zelkmoor County Academy', 'Ashford', 'AZ', 39],
  ['Larkfen School', 'Oak Glen', 'CA', 10],
];
const at = (district: string, state: string): number =>
  DISTRICTS.findIndex(([name, there]) => name === district && there === state);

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
  // The one school of an academy is in the other list.
  position === 7 || position === 39
    ? []
    : towns.map((city) => school(`School ${place}`, city, state, position)),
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
const ZIPS = new Map([
  ['38199', [districts[at('Birchfen County School District', 'MS')]!]],
  ['37199', [districts[at('Birchfen County', 'TN')]!]],
]);
const files = packFind([...schools, ...districts], STAMP, ZIPS);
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
    assert.ok((await told('wrenwood schools quenby')).includes('Quenby, OH'));
  });

  it('are found by another kind only where the directory leaves the kind out', async () => {
    assert.deepEqual(await told('larkfen county schools pine hollow'), ['one', 'Larkfen, FL']);
    assert.notEqual((await told('larkfen county schools oak glen'))[0], 'one');
    for (const [town, name] of [
      ...[['birchbend', 'Mossfen, NV'] as const, ['birchford', 'Mossfen 01, SC'] as const],
      ...[['birchdale', 'Mossfen District, UT'] as const],
    ])
      for (const said of [`mossfen county schools ${town}`, `mossfen schools ${town}`])
        assert.deepEqual(await told(said), ['one', name], said);
    // Another district of the county than the county's.
    for (const said of [
      ...['wrenwood city schools two rivers', 'wrenwood unified school district two rivers'],
      ...['two rivers city schools wrenwood', 'larkfen unified fernfen elementary'],
    ])
      assert.notDeepEqual(await told(said), KENTUCKY, said);
    assert.notDeepEqual(await told('larkfen unified fernfen'), ['one', 'Fernfen Elementary, CA']);
    assert.notEqual((await told('fernfen unified fernridge'))[0], 'one');
    assert.notEqual((await told('elderfen county schools ashmill'))[0], 'one');
    assert.deepEqual(await told('wrenwood county unified schools two rivers'), KENTUCKY);
  });
});

describe('a district in a whole question', () => {
  it('is found by its county and a town, without a word for schools', async () => {
    for (const said of [
      ...['is school closed tomorrow in wrenwood county two rivers ky'],
      ...['is there school tomorrow in wrenwood county, two rivers'],
      ...['is school closed tomorrow in two rivers, wrenwood county'],
    ])
      assert.deepEqual(await told(said), KENTUCKY, said);
    assert.notEqual(
      (await told('is school closed tomorrow in wrenwood county birchmoor'))[0],
      'one',
    );
  });

  it('can be called a school system', async () => {
    for (const said of [
      ...['wrenwood county school system two rivers', 'wrenwood county public school system ky'],
      ...['is the two rivers wrenwood county school system closed today'],
    ])
      assert.deepEqual(await told(said), KENTUCKY, said);
    assert.equal((await told('wrenwood county school system'))[0], 'several');
    assert.equal((await told('zorpwood county school system two rivers'))[0], 'none');
  });
});

describe('a district and a town that others have as well', () => {
  it('are both of two states, whatever more one of them is called', async () => {
    const both = ['several', 'Birchfen County School District, MS', 'Birchfen County, TN'];
    for (const said of [
      ...['birchfen county schools elmbend', 'birchfen county elmbend'],
      ...['birchfen county school district elmbend', 'is birchfen county closed today in elmbend'],
    ])
      assert.deepEqual(await told(said), both, said);
  });

  it('are both where the town is written in two ways', async () => {
    for (const said of ['birchfen county schools st rowan', 'birchfen county schools saint rowan'])
      assert.equal((await told(said))[0], 'several', said);
  });

  it('are the one where the ZIP code or the state is', async () => {
    for (const said of [
      'birchfen county schools elmbend 37199',
      'birchfen county schools elmbend tn',
    ])
      assert.deepEqual(await told(said), ['one', 'Birchfen County, TN'], said);
    for (const said of [
      'birchfen county schools elmbend 38199',
      'birchfen county schools elmbend ms',
    ])
      assert.deepEqual(await told(said), ['one', 'Birchfen County School District, MS'], said);
  });

  it('are the town’s own district too, where the text can mean it', async () => {
    const both = ['several', 'Hazelbend County Schools, NC', 'Larkford City Schools, NC'];
    for (const said of [
      ...['larkford schools hazelbend county', 'hazelbend county larkford schools'],
      ...['are larkford public schools closed tomorrow in hazelbend county'],
      ...['larkford school district hazelbend county'],
      ...['is school closed tomorrow in larkford, hazelbend county'],
    ])
      assert.deepEqual(await told(said), both, said);
    for (const said of [
      ...['hazelbend county schools larkford', 'hazelbend county larkford'],
      ...['st rowan schools hazelbend county', 'larkford hazelbend county schools'],
    ])
      assert.deepEqual(await told(said), ['one', 'Hazelbend County Schools, NC'], said);
  });

  it('are the town’s own district too where its name says more, but for a single school', async () => {
    const both = ['several', 'Hazelbend County Schools, NC', 'Thornfen-Birchlow Schools, NC'];
    for (const said of ['thornfen schools hazelbend county', 'thornfen, hazelbend county, nc'])
      assert.deepEqual((await told(said)).sort(), [...both].sort(), said);
    for (const said of [
      ...['ashlark schools hazelbend county', 'hazelbend county schools thornfen'],
      ...['three ashlow schools hazelbend county'],
    ])
      assert.deepEqual(await told(said), ['one', 'Hazelbend County Schools, NC'], said);
    assert.deepEqual((await told('rowanmere schools cedarfen county')).sort(), [
      'Cedarfen County, MS',
      'Rowanmere School District, MS',
      'several',
    ]);
  });
});

describe('a town that a district or a state is called by', () => {
  it('says the district only with a word of its name beside it', async () => {
    for (const said of ['pinefen lakes schools', 'are pinefen lakes public schools closed'])
      assert.notEqual((await told(said))[0], 'one', said);
    for (const said of ['pinefen lakes pinefen county schools', 'pinefen schools pinefen lakes'])
      assert.deepEqual(await told(said), ['one', 'Pinefen, FL'], said);
    for (const said of [
      'hazelbend lakes hazelbend county schools',
      'hazelbend county hazelbend lakes',
    ])
      assert.deepEqual(await told(said), ['one', 'Hazelbend County Schools, NC'], said);
  });

  it('is found where it is called like a state, after those of that state', async () => {
    assert.deepEqual(await told('rowanford county schools nevada'), [
      'one',
      'Rowanford County, GA',
    ]);
    const [match, ...both] = await told('alderfen school district nevada');
    assert.deepEqual([match, both.length], ['several', 2]);
    assert.ok(
      both.every((name) => name.endsWith(', NV')),
      both.join(),
    );
  });

  it('is a county’s and not the state’s, where that is written alike', async () => {
    for (const said of ['elderfen schools ashmill co', 'elderfen r-1 schools ashmill colorado'])
      assert.deepEqual(await told(said), ['one', 'Elderfen R-1, CO'], said);
    assert.deepEqual(await told('ashmill school district 27z co'), [
      'one',
      'School District 27Z, CO',
    ]);
  });

  it('is no district’s that is called like the state of the question', async () => {
    for (const said of ['are delaware schools closed in fernbend', 'delaware schools fernbend'])
      assert.notEqual((await told(said))[0], 'one', said);
    for (const said of ['delaware county schools fernbend', 'delaware schools fernbend wv'])
      assert.deepEqual(await told(said), ['one', 'Delaware County, WV'], said);
    assert.deepEqual(await told('ohio elementary district rowanbend'), [
      ...['one', 'Ohio Elementary District, AZ'],
    ]);
  });

  it('gives way to a district that all words are the name of', async () => {
    const [match, first] = await told('twin oaks rowanfen schools');
    assert.deepEqual(
      [match, first],
      ['close', 'Twin Oaks-Old Rowanfen Central School District, NY'],
    );
    assert.deepEqual(await told('rowanfen schools'), ['one', 'Rowanfen School District, NY']);
  });

  it('can stand before a name that begins with a kind of district', async () => {
    assert.deepEqual(await told('ashford community alderbend academy'), [
      ...['one', 'Community Alderbend Academy, CA'],
    ]);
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
    assert.equal((await told('wrenwood county schools bellmoor'))[0], 'none');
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
    // Also where that is a word for a kind of district.
    for (const said of ['Zelkmoor County Academy, Ashford, AZ', 'zelkmoor county academy ashford'])
      assert.deepEqual(await told(said), ['one', 'Zelkmoor County Academy, AZ'], said);
  });

  it('that is Catholic, a charter or a magnet is not the district’s', async () => {
    for (const kind of ['catholic', 'charter', 'magnet'])
      assert.notEqual((await told(`wrenwood county ${kind} schools two rivers`))[0], 'one', kind);
    assert.notEqual((await told('wrenwood county schools 7 two rivers'))[0], 'one');
  });

  it('is asked for where the text says a level, unless all schools of the level are', async () => {
    for (const said of [
      ...[
        'wrenwood county schools two rivers high school',
        'two rivers high wrenwood county schools',
      ],
      ...['wrenwood county public schools larkholt high school mount larkholt'],
    ])
      assert.notDeepEqual(await told(said), KENTUCKY, said);
    assert.deepEqual(
      await told('are wrenwood county high schools closed tomorrow in two rivers'),
      KENTUCKY,
    );
  });

  it('is meant where the text says its own name beside the district’s', async () => {
    for (const said of [
      'birchfen county elmbend school',
      'birchfen county elmbend school elmbend tn',
    ])
      assert.deepEqual(await told(said), ['one', 'Elmbend School, TN'], said);
    // No school is called "schools": never sure.
    assert.deepEqual(await told('birchfen county schools elmbend school elmbend'), [
      ...['close', 'Elmbend School, TN'],
    ]);
    assert.deepEqual(await told('maplefen academies maplefen oakford oakford'), [
      ...['one', 'Maplefen Oakford, TX'],
    ]);
    assert.deepEqual(await told('maplefen academies oakford'), ['one', 'Maplefen Academies, TX']);
    assert.deepEqual(await told('delaware county rivermoor community'), [
      ...['one', 'Rivermoor Community School, WV'],
    ]);
    // "School district" is not the school alone.
    assert.deepEqual(await told('larkfen school district oak glen'), [
      ...['several', 'Larkfen Unified, CA', 'Larkfen School, CA'],
    ]);
  });

  it('is as likely where it is called by the town alone, and no word asks for schools', async () => {
    assert.deepEqual(await told('delaware county fernbend'), [
      ...['several', 'Delaware County, WV', 'Fernbend, WV'],
    ]);
    assert.deepEqual(await told('elmbend birchfen county tn'), [
      ...['several', 'Birchfen County, TN', 'Elmbend School, TN'],
    ]);
  });

  it('is told beside the district that is only that school, unless it is said twice', async () => {
    assert.deepEqual(await told('oakbend charter district ashford'), [
      ...['several', 'Oakbend Charter District, CA', 'Oakbend Charter, CA'],
    ]);
    // One school is not "schools".
    assert.equal((await told('oakbend charter schools ashford'))[0], 'several');
    for (const said of [
      'oakbend charter ashford',
      'oakbend charter district oakbend charter ashford',
    ])
      assert.deepEqual(await told(said), ['one', 'Oakbend Charter, CA'], said);
  });

  it('is found by the word that both are called, if the text has none of the district’s', async () => {
    assert.deepEqual(await told('zelkfen oakford'), ['one', 'Zelkfen - West, TX']);
    assert.deepEqual(await told('zelkfen public schools oakford'), [
      'one',
      'Zelkfen Public Schools, TX',
    ]);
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

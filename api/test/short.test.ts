/**
 * A district by its letters, a city of many districts and a ZIP code (src/short.ts). The names are
 * made up; the ids under the letters are those of the one list (web/src/search/short-names.ts), as
 * is what New York City's districts are called.
 */
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { after, before, describe, it } from 'node:test';
import { PREDICTION_PARTS, partOf } from '../../web/src/data/open-address.ts';
import { FIND_HEAD, packFind, shortFile, type Listed } from '../../web/src/search/find-format.ts';
import { find, type Finding } from '../src/finder.ts';
import { zipIn } from '../src/short.ts';
import {
  NAMES,
  SITE_LIST,
  closings,
  ms,
  partAddress,
  startWorld,
  wordAddress,
  type World,
} from './open-world.ts';

/** Under "jcps" in the list: Kentucky, and two in North Carolina. */
const KENTUCKY = '2102990';
const [CAROLINA, SMALL] = ['3702370', '3702340'];

type District = readonly [id: string, name: string, state: string, towns: readonly string[]];
const DISTRICTS: readonly District[] = [
  ['3699901', 'New York City Geographic District # 1', 'NY', ['Quenby', 'Quenby']],
  ['3699902', 'New York City Geographic District # 2', 'NY', Array<string>(5).fill('Quenby')],
  // Its schools are not beside those of the others in the directory.
  [SMALL, 'Mill Fork County Schools', 'NC', ['Mill Fork']],
  ['3699903', 'New York City Geographic District # 3', 'NY', Array<string>(3).fill('Quenby')],
  [CAROLINA, 'Pine Hollow County Schools', 'NC', ['Pine Hollow', 'Two Rivers']],
  [KENTUCKY, 'Wrenwood County', 'KY', ['Wrenwood', 'Wrenwood', 'Oak Glen']],
  ['2699901', 'Brooklyn Area Schools', 'MI', ['Brooklyn', 'Brooklyn']],
  // Florida's districts are counties, and the directory does not say so.
  ['1201440', 'Bellmoor', 'FL', ['Bellmoor', 'Bellmoor', 'Bellmoor', 'Bellmoor']],
  ['1399901', 'Bellmoor County', 'GA', ['Bellmoor']],
  ['1799901', 'Quenby Township HSD 903', 'IL', ['Quenby', 'Quenby']],
  ['1799902', 'Mill Fork HSD 904', 'IL', ['Mill Fork']],
  ['1799903', 'Mill Fork ESD 12', 'IL', ['Mill Fork']],
  // The biggest of its name is the last one in the order of the states.
  ['0199901', 'Friday Hollow City', 'AL', ['Friday Hollow']],
  ['5199901', 'Friday Hollow City', 'VA', ['Friday Hollow', 'Friday Hollow', 'Friday Hollow']],
  // Most of the schools in towns called Larkmoor are another state's, in a district of another name.
  ['4099901', 'Larkmoor', 'OK', ['Larkmoor', 'Larkmoor']],
  ['4799901', 'Tall Pine County', 'TN', ['Larkmoor', 'Larkmoor', 'Larkmoor', 'Cedarmoor']],
  // And one that is not called after its town.
  ['4999901', 'Cedarmoor District', 'UT', ['Star Lake', 'Star Lake']],
  ['3099901', 'Independent Elementary', 'MT', ['Star Lake']],
  ['1899901', 'Wrenmoor City Area Schools', 'IN', ['Wrenmoor City']],
  ['2399901', 'Long Island Public Schools', 'ME', ['Long Island']],
];
type School = readonly [name: string, town: string, state: string];
const PRIVATE: readonly School[] = [
  ['JCPS Quenby Academy', 'Quenby', 'MI'],
  ['NYC Wrenwood High School', 'Quenby', 'NY'],
  ['Creekside High School', 'Philadelphia', 'PA'],
  ['Creekside High School', 'Quenby', 'MI'],
  ['Creekside High School', 'Quenby', 'OH'],
  ['Friday Hollow School', 'Quenby', 'MI'],
  ['Star High School', 'Bellmoor', 'KY'],
  ['Wrenmoor College High School', 'Quenby', 'MA'],
  ['University School', 'Quenby', 'OH'],
  ['Vale High School', 'Quenby', 'OH'],
  ['Kindercare', 'Mill Fork', 'PA'],
  ['New York School', 'Quenby', 'OH'],
];

const none = { grades: null, low: null, high: null, first: null, schools: null };
let place = 0;
const districts: Listed[] = [];
const schools: Listed[] = DISTRICTS.flatMap(([id, name, state, towns], position) => {
  const first = place;
  const own = { ...none, id, position, name, city: null, state, first, schools: towns.length };
  districts.push({ ...own, district: null, districtName: null });
  return towns.map((city, n) => ({
    ...{ ...none, id: `${id}${String(n).padStart(5, '0')}`, position: place++ },
    // One of them is known by the letters of its district.
    ...{ name: id === KENTUCKY && n === 2 ? 'Star High School' : `School ${id} ${n}` },
    ...{ city, state, district: position, districtName: name },
  }));
});
schools.push(
  ...PRIVATE.map(([name, city, state], n) => ({
    ...{ ...none, id: `Z99999${String(n).padStart(2, '0')}`, position: place++, name, city, state },
    ...{ district: null, districtName: null },
  })),
);
const at = (id: string): Listed => [...districts, ...schools].find((each) => each.id === id)!;
const STAMP = { generated_on: '2026-10-14', schools: place, districts: districts.length };
const ZIPS = new Map([
  // Two districts, and three schools nearest it.
  ['48199', [at(KENTUCKY), at(SMALL), ...schools.slice(20, 23)]],
  ['48198', [schools[0]!]],
  // In a state with one of the three schools of a name.
  [
    '48197',
    [schools.find(({ name, state }) => name === 'Creekside High School' && state === 'MI')!],
  ],
]);
const files = packFind([...schools, ...districts], STAMP, ZIPS);
/** The same as an older build of the site has them. */
const older = packFind([...schools, ...districts], STAMP);
for (const [name, text] of older) older.set(name, text.replace(/\n@:[^@]*/gu, '\n'));

const ask = (text: string, state: string | null = null, from = files): Promise<Finding> =>
  find(text, state, (name) => Promise.resolve(from.get(name) ?? null));
/** The match and what fits alike, in its order. */
async function told(text: string, state: string | null = null, from = files): Promise<string[]> {
  const { match, found, alike } = await ask(text, state, from);
  return [match, ...found.slice(0, alike).map(({ entry }) => `${entry.name}, ${entry.state}`)];
}
const [KY, NC, NC2] = [
  'Wrenwood County, KY',
  'Pine Hollow County Schools, NC',
  'Mill Fork County Schools, NC',
];

describe('the letters of a district', () => {
  it('are all districts known by them, the biggest first', async () => {
    for (const said of [
      'jcps',
      'is JCPS closed tomorrow',
      'jcps schools snow day',
      'J.C.P.S. closed',
    ])
      assert.deepEqual(await told(said), ['several', KY, NC, NC2], said);
  });

  it('are one with its state or a town of its schools', async () => {
    for (const said of [
      'is jcps closed tomorrow in wrenwood',
      'jcps kentucky',
      'jcps ky snow day',
      'oak glen jcps closed',
    ])
      assert.deepEqual(await told(said), ['one', KY], said);
    assert.deepEqual(await told('jcps closed', 'KY'), ['one', KY]);
    assert.deepEqual(await told('jcps closed', 'NC'), ['several', NC, NC2]);
    assert.deepEqual(await told('jcps two rivers'), ['one', NC]);
  });

  it('leave a school its name that has them itself', async () => {
    for (const said of ['JCPS Quenby Academy', 'is jcps quenby academy closed tomorrow'])
      assert.deepEqual(await told(said), ['one', 'JCPS Quenby Academy, MI'], said);
  });

  it('beside a school’s name say whose it is', async () => {
    assert.deepEqual(await told('star high school jcps closed'), ['one', 'Star High School, KY']);
  });

  it('are nobody’s where the place is another one', async () => {
    const [match] = await told('jcps bellmoor');
    assert.ok(match === 'none' || match === 'close', match);
  });

  it('find what they did before in files that are older than this code', async () => {
    assert.equal(older.get(shortFile('jcps'))!.includes('@:jcps'), false);
    assert.equal((await told('is jcps closed tomorrow', null, older))[0], 'close');
    assert.deepEqual(await told('wrenwood county schools', null, older), ['one', KY]);
    assert.equal((await told('is school closed in 48199', null, older))[0], 'none');
  });
});

describe('a city of many districts', () => {
  it('is all of them, the biggest first', async () => {
    for (const said of [
      'nyc public schools snow day tomorrow',
      'are nyc schools closed tomorrow',
      'nyc snow day',
      'New York City Department of Education closed',
      'brooklyn nyc schools closed',
      'bronx public schools snow day',
      'queens ny schools closed',
      'are public schools in nyc closed',
      'public schools in queens',
      'are schools closed in new york',
      'snow day new york',
      'snow day chances queens tomorrow',
    ]) {
      const { match, found, city, cityCount } = await ask(said);
      assert.deepEqual([match, city, cityCount], ['several', 'New York City', 3], said);
      const names = found.slice(0, 3).map(({ entry }) => entry.name.slice(-1));
      assert.deepEqual(names, ['2', '3', '1'], said);
    }
  });

  it('has a town of its borough’s name in another state beside it', async () => {
    for (const said of [
      'brooklyn schools closed',
      'are schools closed in brooklyn tomorrow',
      'snow day brooklyn',
    ]) {
      const [match, ...found] = await told(said);
      assert.deepEqual([match, found.length], ['several', 4], said);
      assert.equal(found.at(-1), 'Brooklyn Area Schools, MI');
    }
    assert.deepEqual(await told('brooklyn mi schools'), ['one', 'Brooklyn Area Schools, MI']);
  });

  it('is not a school that has it in its name', async () => {
    assert.deepEqual(await told('nyc wrenwood high school'), [
      'one',
      'NYC Wrenwood High School, NY',
    ]);
  });
});

describe('a town’s short name', () => {
  it('is read as the town', async () => {
    for (const said of ['creekside high school philly', 'is creekside high in philly closed'])
      assert.deepEqual(await told(said), ['one', 'Creekside High School, PA'], said);
  });
});

describe('a ZIP code', () => {
  it('is read with the words around it, and is no other number', () => {
    for (const said of [
      ...['48199', 'is school closed in 48199', '48199-1234 snow day', 'my zip code is 48199'],
      ...['snow day chance zip 48199?', 'schools near 48199 closed', '48199 area schools'],
    ])
      assert.equal(zipIn(said)?.zip, '48199', said);
    for (const said of ['PS 321', '481990', 'Quenby District (48199)', '12/30/20261', '#48199'])
      assert.equal(zipIn(said), null, said);
  });

  it('has the districts there and the schools nearest, and is never sure', async () => {
    for (const said of ['is school closed in 48199', '48199', 'snow day chance 48199']) {
      const { match, near, found } = await ask(said);
      assert.deepEqual([match, near, found.length], ['several', '48199', 5], said);
      assert.deepEqual(
        found.map(({ entry }) => entry.id),
        ZIPS.get('48199')!.map(({ id }) => id),
      );
    }
    assert.equal((await ask('is school closed in 48198')).match, 'close');
    const { match, near } = await ask('is school closed in 48100');
    assert.deepEqual([match, near], ['none', '48100']);
  });

  it('tells which one of a name is meant, and never hides it', async () => {
    assert.deepEqual(await told('creekside high school'), [
      ...['several', 'Creekside High School, MI', 'Creekside High School, OH'],
      'Creekside High School, PA',
    ]);
    // Its schools are Michigan's.
    const only = await told('creekside high school 48197 closed');
    assert.deepEqual(only, ['one', 'Creekside High School, MI']);
    assert.deepEqual(await told('is wrenwood county closed 48100'), ['one', KY]);
    // Two of the name in its state, and one of them in the district there.
    const [two, one] = [await told('star high school', 'KY'), await ask('star high school 48199')];
    assert.deepEqual(two, ['several', 'Star High School, KY', 'Star High School, KY']);
    assert.deepEqual([one.match, one.found[0]?.entry.town], ['one', 'Oak Glen']);
  });

  it('is told beside a name that nobody has', async () => {
    const { match, near, name } = await ask('zorptown academy 48199 closed');
    assert.deepEqual([match, near, name], ['close', '48199', 'zorptown academy']);
  });
});

describe('one that is only called like what was said', () => {
  it('is not sure where the ZIP code beside its name is in another state', async () => {
    const { match, name } = await ask('jcps quenby academy 48198');
    assert.deepEqual([match, name], ['close', 'jcps quenby academy, 48198']);
  });

  it('is not looked for in the state or the second ZIP code beside a ZIP code', async () => {
    for (const said of ['48199 mi', '48199 or 48198', 'closings 48199, Michigan']) {
      const { match, near, found } = await ask(said);
      assert.deepEqual([match, near, found.length], ['several', '48199', 5], said);
    }
  });

  it('is no college', async () => {
    for (const said of [
      ...['wrenmoor college closed tomorrow', 'university of ohio snow day'],
      'wrenmoor college 48199',
    ]) {
      const { match, college } = await ask(said);
      assert.deepEqual([match, college], ['close', true], said);
    }
    for (const said of ['wrenmoor state closed', 'is quenby state university closed']) {
      const { match, college } = await ask(said);
      assert.ok(college && (match === 'none' || match === 'close'), `${said}: ${match}`);
    }
    assert.deepEqual(await told('wrenmoor college high school'), [
      ...['one', 'Wrenmoor College High School, MA'],
    ]);
    assert.deepEqual(await told('university school quenby'), ['one', 'University School, OH']);
  });

  it('is no city that has "State" for its "City"', async () => {
    assert.deepEqual(await told('wrenmoor city schools'), [
      'one',
      'Wrenmoor City Area Schools, IN',
    ]);
    assert.equal((await told('wrenmoor state schools closed'))[0], 'none');
  });

  it('is no kind of district, whatever number is beside it', async () => {
    for (const said of ['isd 196 closed', 'isd 279', 'cisd closed tomorrow'])
      assert.notEqual((await told(said))[0], 'one', said);
    assert.deepEqual(await told('independent elementary montana'), [
      ...['one', 'Independent Elementary, MT'],
    ]);
  });

  it('is not sure after a state that can be the first word of a longer name', async () => {
    assert.equal((await told('ohio vale high school'))[0], 'close');
    assert.deepEqual(await told('vale high school ohio'), ['one', 'Vale High School, OH']);
    assert.deepEqual(await told('ohio vale high school quenby'), ['one', 'Vale High School, OH']);
  });

  it('is one of two where a town of its name in another state has more schools', async () => {
    for (const said of [
      ...['larkmoor schools closed', 'larkmoor public schools', 'larkmoor school district'],
    ])
      assert.deepEqual(await told(said), ['several', 'Tall Pine County, TN', 'Larkmoor, OK'], said);
    assert.deepEqual(await told('larkmoor oklahoma schools'), ['one', 'Larkmoor, OK']);
    assert.deepEqual(await told('larkmoor schools', 'OK'), ['one', 'Larkmoor, OK']);
    // The files that are older than this code don't tell.
    assert.deepEqual(await told('larkmoor schools', null, older), ['one', 'Larkmoor, OK']);
    // A district that is called after no town of its state is called so for itself.
    assert.deepEqual(await told('cedarmoor district'), ['one', 'Cedarmoor District, UT']);
  });

  it('is asked after where most say it of others that the directory has not', async () => {
    for (const said of ['long island schools closed', 'kindercare closed today'])
      assert.deepEqual(await told(said), ['none'], said);
    assert.deepEqual(await told('kindercare mill fork'), ['one', 'Kindercare, PA']);
    assert.deepEqual(await told('long island maine schools'), [
      ...['one', 'Long Island Public Schools, ME'],
    ]);
  });
});

describe('the order', () => {
  it('has the bigger districts first and before schools, and changes no match', async () => {
    const [match, ...found] = await told('are friday hollow schools closed');
    assert.equal(match, 'several');
    assert.deepEqual(found.slice(0, 2), ['Friday Hollow City, VA', 'Friday Hollow City, AL']);
    const all = await told('friday hollow school district');
    assert.deepEqual(all.slice(1, 3), found.slice(0, 2));
  });

  it('has Florida’s counties among those of their name', async () => {
    assert.deepEqual(await told('bellmoor county schools closed'), [
      ...['several', 'Bellmoor, FL', 'Bellmoor County, GA'],
    ]);
  });

  it('is sure of a district without the letters of its kind, where no other is called so', async () => {
    assert.deepEqual(await told('snow day at quenby township'), [
      'one',
      'Quenby Township HSD 903, IL',
    ]);
    // Two share the town, and none of them is called by that alone.
    assert.deepEqual(await told('mill fork illinois school district'), [
      ...['several', 'Mill Fork HSD 904, IL', 'Mill Fork ESD 12, IL'],
    ]);
  });
});

describe('the answer', () => {
  const [AT, READ] = ['2027-01-12T12:02:00Z', '2027-01-12T12:00:41Z'];
  let world: World;
  before(async () => {
    world = await startWorld();
    const { files: old } = world.host;
    world.host.files = new Map(
      [...files].map(([name, text]) => [
        wordAddress('x').replace(/[^/]*$/u, name),
        gzipSync(text) as Uint8Array,
      ]),
    );
    assert.ok(files.has(FIND_HEAD) && old.has(SITE_LIST));
    world.host.files.set(
      SITE_LIST,
      JSON.stringify({ schema_version: 1, directory: STAMP, files: NAMES, live: {} }),
    );
    const day = { state: 'forecast', p_no_school: 0.42, p_delay: 0.1, reasons: [0] };
    const biggest = { district: 1, time_zone: 'America/New_York', days: [day, day] };
    world.host.files.set(
      partAddress('3699902'),
      JSON.stringify({
        ...{ schema_version: 1, generated_at: '2027-01-12T11:40:00Z', directory: STAMP },
        ...{ days: ['2027-01-12', '2027-01-13'], districts: [biggest], zones: [], schools: [] },
        ...{ outlooks: [], part: partOf('3699902'), parts: PREDICTION_PARTS, school_rows: [] },
      }),
    );
  });
  after(() => world.api.close());

  let minute = 0;
  const position = (id: string): number => at(id).position;
  /** The whole answer, with these schools closed today. */
  async function answer(text: string, closed: readonly string[] = []) {
    const later = (time: string): string =>
      new Date(ms(time) + minute * 120_000).toISOString().replace('.000', '');
    minute++;
    const rows = closed.map((id) => ({ id, status: 0 as const }));
    world.host.closings = closings(later(READ), { '2027-01-12': rows }, STAMP, position);
    world.host.now = ms(later(AT));
    const r = await world.api.call('GET', `/v1/search?q=${encodeURIComponent(text)}`, {
      origin: null,
      headers: { 'X-Test-Now': String(world.host.now) },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  }
  const city = schools.filter(({ id }) => id.startsWith('36999')).map(({ id }) => id);

  it('counts a city’s schools in all its districts, and says closed only of all', async () => {
    const ASKED = 'nyc public schools closed tomorrow';
    const no = await answer(ASKED);
    assert.deepEqual([no.match, no.match_count, no.matches.length], ['several', 3, 3]);
    assert.match(
      no.answer,
      /^New York City \(its 3 public school districts together\) has no closing or delay posted so far for Tue, Jan 12 .* Snow day chance for Tue, Jan 12: 42%, and for Wed, Jan 13: 42% in New York City Geographic District # 2, its largest\.$/,
    );
    const some = await answer(ASKED, city.slice(1));
    assert.match(some.answer, /^New York City \(.*\) has 9 of 10 schools closed on Tue, Jan 12/);
    assert.doesNotMatch(some.answer, /is closed/);
    // Another district's closings are not the city's: its schools stand between them.
    const others = await answer(ASKED, [`${SMALL}00000`]);
    assert.match(others.answer, /has no closing or delay posted so far for Tue, Jan 12 or/);
    const every = await answer(ASKED, city);
    assert.match(every.answer, /^New York City \(.*\) is closed on Tue, Jan 12/);
  });

  it('asks after a town that is called like a borough', async () => {
    const { answer: says } = await answer('brooklyn schools closed');
    assert.match(
      says,
      /^New York City .* Or do you mean another one\? Brooklyn Area Schools \(MI\)\.$/,
    );
  });

  it('says what is near a ZIP code, and picks no school', async () => {
    const { match, answer: says } = await answer('is school closed in 48199', [`${SMALL}00000`]);
    assert.equal(match, 'several');
    assert.match(
      says,
      /^Near 48199: Wrenwood County \(KY\) has no closing .* Mill Fork County Schools \(NC\) is closed on Tue, Jan 12.* Schools near there: .*; .*; .*\. Which school do you mean\? Ask again with its name\.$/,
    );
    const { answer: nobody } = await answer('is school closed in 48100');
    assert.equal(
      nobody,
      "Snowlight can't place the ZIP code 48100, or knows no school within 20 miles of it. Ask again with the school's name, city and state.",
    );
    const { answer: unknown } = await answer('zorptown academy 48199');
    assert.match(
      unknown,
      /^Snowlight found no school or district called "zorptown academy"\. Near 48199: /,
    );
  });

  it('says that it has no colleges', async () => {
    const { answer: nobody } = await answer('zorptown state closed');
    assert.equal(
      nobody,
      'Snowlight has no colleges or universities, only schools up to 12th grade, so it can\'t say if "zorptown state" is closed.',
    );
    const { answer: like } = await answer('wrenmoor college closed tomorrow');
    assert.match(
      like,
      /^Snowlight has no colleges or universities, only schools up to 12th grade, so "wrenmoor college" may not be what is meant here\. The closest is: Wrenmoor College High School/,
    );
  });

  it('says a district’s whole name and state for its letters', async () => {
    const { match, answer: says } = await answer('jcps ky closed');
    assert.equal(match, 'one');
    assert.match(says, /^Wrenwood County \(KY\) has no closing/);
  });
});

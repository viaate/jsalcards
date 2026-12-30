/**
 * Questions about a town (src/finder.ts ofTown): the districts that run its public schools, as the
 * build works them out from where each district's schools stand (web/src/search/find-format.ts), and
 * the sentence that says so (src/ask.ts). Every place, district and school is made up.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { gzipSync } from 'node:zlib';
import { packFind, type Listed } from '../../web/src/search/find-format.ts';
import { find, type Finding } from '../src/finder.ts';
import {
  NAMES,
  SITE_LIST,
  closings,
  ms,
  startWorld,
  wordAddress,
  type World,
} from './open-world.ts';

interface Run {
  /** The towns, how many schools of the district stand in each, and the pupils of all there. */
  readonly in: readonly (readonly [town: string, schools: number, pupils: number])[];
  readonly charter?: boolean;
  readonly online?: boolean;
}
const DISTRICTS: readonly (readonly [name: string, state: string, run: Run])[] = [
  // It runs the schools of a town that nothing of it is called by.
  ['Wrenwood County Schools', 'MI', { in: [['Quenby', 12, 6_000]] }],
  // A charter school's own district, and an online school with many pupils: neither runs a town's.
  ['Quenby Charter Academy', 'MI', { in: [['Quenby', 1, 5_000]], charter: true }],
  ['Pine Hollow Online', 'MI', { in: [['Quenby', 1, 9_000]], online: true }],
  // Three share a town: the last is small and called by it. A fourth has a few pupils there.
  ['Pine Hollow County', 'OH', { in: [['Two Rivers', 6, 3_000]] }],
  ['Larkholt Union High', 'OH', { in: [['Two Rivers', 1, 1_000]] }],
  ['Oak Glen Elementary', 'OH', { in: [['Two Rivers', 1, 400]] }],
  ['Two Rivers City', 'OH', { in: [['Two Rivers', 1, 300]] }],
  // A town of the same name in three states, and one that is far bigger than its namesake.
  ['Tall Pine County', 'GA', { in: [['Fernmoor', 5, 2_000]] }],
  ['Fernmoor Local', 'OH', { in: [['Fernmoor', 3, 900]] }],
  ['Star Lake', 'ME', { in: [['Fernmoor', 1, 90]] }],
  ['Birchbend City', 'OH', { in: [['Birchbend', 11, 4_000]] }],
  ['Oakbend Community', 'IA', { in: [['Birchbend', 1, 200]] }],
  // A district that is called like a town of another state, and one like a town of its own state.
  ['Cedarfen County', 'FL', { in: [['Ashmoor', 4, 2_000]] }],
  ['Ashmoor Local', 'OH', { in: [['Sunfen', 2, 700]] }],
  ['Elmbend City', 'OH', { in: [['Elmbend', 5, 2_000]] }],
  ['Elmbend Local', 'OH', { in: [['Star Hollow', 2, 700]] }],
  // Nobody runs this town's schools but charter schools.
  ['Harrow Prep', 'LA', { in: [['Harrow Fen', 3, 900]], charter: true }],
  ['St. Rowan Parish', 'LA', { in: [['St. Rowan', 3, 900]] }],
  // Listed with "Schools" or "School District", and another one is in the town or in one as big.
  ['Larkmoor Schools', 'MI', { in: [['Larkmoor', 3, 900]] }],
  ['Birchmoor Local', 'MI', { in: [['Larkmoor', 1, 500]] }],
  ['Cedar Glen School District', 'WA', { in: [['Cedar Glen', 2, 500]] }],
  ['Fenhollow County', 'NC', { in: [['Cedar Glen', 2, 900]] }],
  // Most of its schools stand under the name of a part of the town.
  [
    'Oakfell City',
    'MI',
    {
      in: [
        ['Oakfell', 3, 900],
        ['East Oakfell', 8, 2_400],
      ],
    },
  ],
  // A state that is a city too, with a school there that is called like the town.
  ['Pine Harbor Island', 'WA', { in: [['Fenbrook', 11, 900]] }],
  // The biggest of its name has private schools alone.
  ['Larkfell Area', 'IN', { in: [['Mossbend', 1, 400]] }],
];
const PRIVATE: readonly (readonly [name: string, town: string, state: string])[] = [
  ['Quenby School', 'Star Hollow', 'OH'],
  ['Quenby Friends Academy', 'Quenby', 'MI'],
  ['Mossbend Academy', 'Mossbend', 'PA'],
  ['Mossbend Friends School', 'Mossbend', 'PA'],
  // Three of one name, and one of them in the town of that name.
  ['Star Hollow School', 'Star Hollow', 'OH'],
  ['Star Hollow School', 'Mossbend', 'PA'],
  ['Star Hollow School', 'Quenby', 'MI'],
  ['Lakes Pine School', 'Lakes Pine', 'LA'],
  ['Pine Lake School', 'Quenby', 'MI'],
  ['Oakfell School', 'Mossbend', 'PA'],
  ['Fenbrook Elementary', 'Washington', 'DC'],
  // Called like a town of its state that it is not in.
  ['Birchbend Primary', 'Fernmoor', 'OH'],
];

const none = { grades: null, low: null, high: null, first: null, schools: null };
const idOf = (position: number): string => `99999${String(position).padStart(2, '0')}`;
let place = 0;
const schools: Listed[] = DISTRICTS.flatMap(([districtName, state, run], district) =>
  run.in.flatMap(([city, count, pupils]) =>
    Array.from({ length: count }, (_, n) => ({
      ...{ ...none, id: `${idOf(district)}${String(n).padStart(5, '0')}`, position: place++ },
      ...{ name: `School ${place}`, city, state, district, districtName },
      ...{ pupils: pupils / count, charter: run.charter === true, online: run.online === true },
    })),
  ),
);
schools.push(
  ...PRIVATE.map(([name, city, state], n) => ({
    ...{ ...none, id: `Z99999${String(n).padStart(2, '0')}`, position: place++, name, city, state },
    ...{ district: null, districtName: null, pupils: 40_000, charter: false, online: false },
  })),
);
const districts: Listed[] = DISTRICTS.map(([name, state], position) => {
  const own = schools.filter(({ district }) => district === position);
  return {
    ...{ ...none, id: idOf(position), position, name, city: null, state },
    ...{ first: own[0]!.position, schools: own.length, district: null, districtName: null },
  };
});
const STAMP = { generated_on: '2026-10-14', schools: place, districts: districts.length };
const files = packFind([...schools, ...districts], STAMP);
/** As a build before this had them: under a town stood only how many schools each state has there. */
const older = new Map(
  [...files].map(([name, text]) => [name, text.replace(/(\n@:town .*\n.*\n)[^@]+/gu, '$1')]),
);

const ask = (text: string, state: string | null = null, from = files): Promise<Finding> =>
  find(text, state, (name) => Promise.resolve(from.get(name) ?? null));
/** The match, the town that is told, and what fits alike in its order. */
async function told(text: string, state: string | null = null, from = files): Promise<string[]> {
  const { match, found, alike, town } = await ask(text, state, from);
  const fit = found.slice(0, alike).map(({ entry }) => `${entry.name}, ${entry.state}`);
  return [match, String(town), ...fit];
}
/** Everyday questions about the town X. */
const FORMS = [
  ...[
    'are schools closed in X tomorrow',
    'are schools closed in X',
    'is there school in X tomorrow',
  ],
  ...['X schools closed today', 'school closings X', 'will schools close in X tomorrow'],
  ...['is there a snow day in X', 'chance of a snow day in X tomorrow'],
];
const SHARED = ['Pine Hollow County, OH', 'Larkholt Union High, OH', 'Two Rivers City, OH'];

describe('a question about a town', () => {
  it('is answered with the district that runs its schools, whatever that is called', async () => {
    for (const form of [...FORMS, 'X', 'snow day X', 'X school closings', 'X public schools'])
      for (const town of ['quenby', 'Quenby, MI', 'quenby michigan'])
        assert.deepEqual(
          await told(form.replace('X', town)),
          ['one', 'Quenby', 'Wrenwood County Schools, MI'],
          `${form}: ${town}`,
        );
    assert.deepEqual(await told('are schools closed in quenby', 'MI'), [
      ...['one', 'Quenby', 'Wrenwood County Schools, MI'],
    ]);
    // No district stands in one town.
    const [first] = (await ask('are schools closed in quenby')).found;
    assert.equal(first!.entry.town, null);
  });

  it('has all districts that share the town, by their pupils there, and one that is called by it', async () => {
    for (const form of FORMS)
      assert.deepEqual(
        await told(form.replace('X', 'two rivers')),
        ['several', 'Two Rivers', ...SHARED],
        form,
      );
    // That is what the one is called.
    for (const said of ['two rivers public schools', 'two rivers school district'])
      assert.deepEqual(
        (await told(said)).slice(0, 3),
        ['one', 'null', 'Two Rivers City, OH'],
        said,
      );
  });

  it('leaves a district the whole name it is listed by', async () => {
    for (const said of ['Larkmoor Schools', 'are larkmoor schools closed tomorrow'])
      assert.deepEqual(await told(said), ['one', 'null', 'Larkmoor Schools, MI'], said);
    for (const said of ['Cedar Glen School District', 'is cedar glen school district closed'])
      assert.deepEqual(await told(said), ['one', 'null', 'Cedar Glen School District, WA'], said);
    assert.equal((await told('are schools closed in larkmoor'))[0], 'several');
    assert.equal((await told('are schools closed in cedar glen'))[0], 'several');
  });

  it('asks for the state where no town of the name is far bigger', async () => {
    const all = ['Tall Pine County, GA', 'Fernmoor Local, OH', 'Star Lake, ME'];
    for (const form of FORMS) {
      const text = form.replace('X', 'fernmoor');
      assert.deepEqual(await told(text), ['several', 'Fernmoor', ...all], form);
      // And what it asks for is enough.
      for (const [state, one] of [
        ['georgia', all[0]!],
        ['Ohio', all[1]!],
        ['me', all[2]!],
      ] as const)
        assert.deepEqual(
          await told(form.replace('X', `fernmoor ${state}`)),
          ['one', 'Fernmoor', one],
          `${form}: ${state}`,
        );
      assert.deepEqual(
        await told(form.replace('X', 'birchbend')),
        ['one', 'Birchbend', 'Birchbend City, OH'],
        form,
      );
      assert.deepEqual(
        await told(form.replace('X', 'birchbend iowa')),
        ['one', 'Birchbend', 'Oakbend Community, IA'],
        form,
      );
    }
  });

  it('has a district too that is called so and stands somewhere else', async () => {
    assert.deepEqual(await told('are schools closed in ashmoor'), [
      ...['several', 'Ashmoor', 'Cedarfen County, FL', 'Ashmoor Local, OH'],
    ]);
    // In one state, the state does not tell them apart.
    assert.deepEqual(await told('are schools closed in elmbend ohio'), [
      ...['several', 'null', 'Elmbend City, OH', 'Elmbend Local, OH'],
    ]);
  });

  it('knows a town by either way to write it', async () => {
    for (const town of ['st rowan', 'St. Rowan', 'saint rowan'])
      assert.deepEqual(await told(`are schools closed in ${town}`), [
        ...['one', 'St. Rowan', 'St. Rowan Parish, LA'],
      ]);
  });

  it('says that it does not know who runs a town of charter or private schools', async () => {
    for (const town of ['harrow fen', 'harrow fen la', 'mossbend pa'])
      assert.deepEqual(await told(`are schools closed in ${town}`), ['none', town], town);
    // Nor where it is said with its state alone: asking for that again would go in a circle.
    assert.deepEqual(await told('harrow fen, LA'), ['none', 'harrow fen, LA']);
    // The biggest of its name, and another has a district: the state tells which is meant.
    assert.deepEqual(await told('are schools closed in mossbend'), ['none', 'null']);
    assert.deepEqual(await told('are schools closed in mossbend indiana'), [
      ...['one', 'Mossbend', 'Larkfell Area, IN'],
    ]);
  });

  it('is none where the text says a school, or a name that others have too', async () => {
    for (const said of ['quenby school', 'is quenby school closed tomorrow'])
      assert.deepEqual(await told(said), ['one', 'null', 'Quenby School, OH'], said);
    const [match, town, district, ...rest] = await told('snow day star hollow');
    assert.deepEqual([match, town, district], ['several', 'null', 'Elmbend Local, OH']);
    assert.equal(rest.length, 3);
    // The schools of a town outweigh the only one that is called so.
    for (const said of ['fenbrook', 'snow day fenbrook', 'fenbrook school closings'])
      assert.deepEqual(await told(said), ['one', 'Fenbrook', 'Pine Harbor Island, WA'], said);
    // And so does the whole district called so.
    for (const said of ['oakfell', 'snow day oakfell', 'oakfell school closings'])
      assert.deepEqual(await told(said), ['one', 'Oakfell', 'Oakfell City, MI'], said);
  });

  it('is the town of the state that is said, and not a school called so elsewhere in it', async () => {
    for (const said of ['birchbend ohio', 'snow day birchbend oh', 'is birchbend, OH closed'])
      assert.deepEqual(await told(said), ['one', 'Birchbend', 'Birchbend City, OH'], said);
    for (const said of ['Fenbrook, Washington', 'are schools closed in fenbrook washington'])
      assert.deepEqual(await told(said), ['one', 'Fenbrook', 'Pine Harbor Island, WA'], said);
    // Said again after its name, it is where the school has to be.
    assert.deepEqual((await told('birchbend primary'))[0], 'one');
    for (const said of ['birchbend primary birchbend', 'is birchbend primary birchbend oh closed'])
      assert.notEqual((await told(said))[0], 'one', said);
    assert.equal((await told('birchbend primary fernmoor'))[0], 'one');
    assert.deepEqual(await told('star hollow school star hollow'), [
      ...['one', 'null', 'Star Hollow School, OH'],
    ]);
    // Nor is it the one whose name and town have these words the other way round.
    assert.equal((await told('pine lake school pine lake'))[0], 'close');
    // A district's own town, where no school of its name is.
    for (const said of [
      'oak glen elementary oak glen',
      'is Oak Glen Elementary, Oak Glen, OH open',
    ])
      assert.deepEqual(await told(said), ['one', 'null', 'Oak Glen Elementary, OH'], said);
  });

  it('finds what it found before in files that don’t say who runs a town’s schools', async () => {
    assert.deepEqual(await told('are schools closed in quenby', null, older), ['none', 'quenby']);
    assert.deepEqual((await told('are schools closed in birchbend', null, older)).slice(2), [
      'Birchbend City, OH',
    ]);
  });
});

describe('the answer to a question about a town', () => {
  let world: World;
  before(async () => {
    world = await startWorld();
    world.host.files = new Map(
      [...files].map(([name, text]) => [
        wordAddress('x').replace(/[^/]*$/u, name),
        gzipSync(text) as Uint8Array,
      ]),
    );
    world.host.files.set(
      SITE_LIST,
      JSON.stringify({ schema_version: 1, directory: STAMP, files: NAMES, live: {} }),
    );
  });
  after(() => world.api.close());

  let minute = 0;
  /** The whole answer, with all schools of these districts closed today. */
  async function answer(text: string, closed: readonly string[] = []) {
    const later = (time: string): string =>
      new Date(ms(time) + minute * 120_000).toISOString().replace('.000', '');
    minute++;
    const rows = schools
      .filter(({ districtName }) => closed.includes(districtName ?? ''))
      .map(({ id }) => ({ id, status: 0 as const }));
    world.host.closings = closings(
      later('2027-01-12T12:00:41Z'),
      { '2027-01-12': rows },
      STAMP,
      (id) => schools.find((each) => each.id === id)!.position,
    );
    world.host.now = ms(later('2027-01-12T12:02:00Z'));
    const r = await world.api.call('GET', `/v1/search?q=${encodeURIComponent(text)}`, {
      origin: null,
      headers: { 'X-Test-Now': String(world.host.now) },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  }
  const DECIDE = 'Private, charter and neighboring schools decide on their own\\.$';

  it('says whose schools it speaks of, and never that the town’s are closed', async () => {
    const { match, matches, answer: open } = await answer('are schools closed in quenby');
    assert.deepEqual([match, matches.length, matches[0].city], ['one', 1, null]);
    const MAIN =
      '^Wrenwood County Schools \\(MI\\), the main public school district in Quenby, MI,';
    assert.match(open, new RegExp(`${MAIN} has no closing or delay posted so far .* ${DECIDE}`));
    const { answer: shut } = await answer('are schools closed in quenby', [
      'Wrenwood County Schools',
    ]);
    assert.match(shut, new RegExp(`${MAIN} is closed on Tue, Jan 12 .* ${DECIDE}`));
  });

  it('has each district of a town that several share', async () => {
    const { answer: says } = await answer('are schools closed in two rivers', ['Two Rivers City']);
    assert.match(
      says,
      new RegExp(
        '^Two Rivers, OH has 3 main public school districts\\. Pine Hollow County \\(OH\\) has no closing .*' +
          `Larkholt Union High \\(OH\\) has no closing .* Two Rivers City \\(OH\\) is closed on Tue, Jan 12 .* ${DECIDE}`,
      ),
    );
  });

  it('asks which state, and then speaks of no private school', async () => {
    const { answer: says } = await answer('are schools closed in fernmoor');
    assert.match(
      says,
      /^There is more than one Fernmoor: in Georgia, Ohio and Maine\. Which one do you mean\? Tall Pine County \(GA\) has no closing/,
    );
    assert.doesNotMatch(says, /Private/);
  });

  it('asks for a name where nobody knows whose the schools are', async () => {
    const { answer: says } = await answer('are schools closed in harrow fen');
    assert.equal(
      says,
      'Snowlight doesn\'t know which district runs the schools in "harrow fen". Ask again with the name of a school or a district there.',
    );
  });
});

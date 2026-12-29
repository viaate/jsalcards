/** A school by the question people type around its name (src/question.ts, part.ts). Made-up schools. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { packFind, type Listed } from '../../web/src/search/find-format.ts';
import { TEXT_MOST, find, readAs, type Finding } from '../src/finder.ts';
import { withoutPart } from '../src/part.ts';
import { readings } from '../src/question.ts';

type Row = readonly [name: string, town: string, state: string];
const SCHOOLS: readonly Row[] = [
  ['Wrenwood High School', 'Two Rivers', 'MI'],
  // The same name in two states, one of them by its campus.
  ['Oak Glen School', 'Pine Hollow', 'OH'],
  ['The Oak Glen School - Quenby Campus', 'Quenby', 'MI'],
  // Two campuses in one town, and no school without one.
  ['Creekside Academy - North Campus', 'Two Rivers', 'MI'],
  ['Creekside Academy - South Campus', 'Two Rivers', 'MI'],
  // A school and its parts in one town.
  ['Bellmoor School', 'Quenby', 'MI'],
  ['Bellmoor School Upper School', 'Quenby', 'MI'],
  ['Bellmoor School (Annex)', 'Quenby', 'MI'],
  // Parts in another town.
  ['Mill Fork High School', 'Two Rivers', 'MI'],
  ['Mill Fork High (Continuation)', 'Quenby', 'MI'],
  // Names with a question's words in them.
  ['Snow Quenby Elementary', 'Quenby', 'MI'],
  ['Friday Hollow High School', 'Pine Hollow', 'MI'],
  ['Open Meadow School', 'Two Rivers', 'MI'],
  ['Meadow School', 'Quenby', 'MI'],
  ['Will Wrenwood Elementary', 'Two Rivers', 'MI'],
  ['Leaders of Tomorrow Academy', 'Quenby', 'MI'],
  ['Evening Star School', 'Two Rivers', 'OH'],
  ['Star School', 'Two Rivers', 'OH'],
  ['IS 987 Quenby', 'Quenby', 'MI'],
  ['Last Chance High School', 'Quenby', 'MI'],
  ['Quenby Virtual', 'Quenby', 'MI'],
  ['Two Rivers Day School', 'Two Rivers', 'MI'],
  ['Pine Hollow High School', 'Pine Hollow', 'MI'],
  ['School for the Arts of Quenby', 'Quenby', 'MI'],
  ['Quenby Middle School 7/8', 'Quenby', 'MI'],
];
const DISTRICTS: readonly Row[] = [
  ['Pine Hollow Area Schools', 'Pine Hollow', 'MI'],
  ['Two Rivers Public Schools', 'Two Rivers', 'MI'],
];
const listed: Listed[] = [
  ...SCHOOLS.map(([name, city, state], position) => ({
    ...{ id: `2699990${String(position).padStart(5, '0')}`, position, name, city, state },
    ...{ grades: null, low: null, high: null, first: null, schools: null },
    ...{ district: null, districtName: null },
  })),
  ...DISTRICTS.map(([name, city, state], position) => ({
    ...{ id: `269999${position}`, position, name, city, state },
    ...{ grades: null, low: null, high: null, first: 0, schools: 3 },
    ...{ district: null, districtName: null },
  })),
];
const files = packFind(listed, {
  generated_on: '2026-10-14',
  schools: SCHOOLS.length,
  districts: DISTRICTS.length,
});

let asked = 0;
const ask = (text: string, state: string | null = null): Promise<Finding> =>
  find(text, state, (name) => {
    asked++;
    return Promise.resolve(files.get(name) ?? null);
  });
/** The match, and the names that fit alike with their towns. */
async function told(text: string, state: string | null = null): Promise<string[]> {
  const { match, found, alike } = await ask(text, state);
  const fit = found.slice(0, alike).map(({ entry }) => `${entry.name}, ${entry.town}`);
  return [match, ...fit.sort()];
}

/** Everyday questions: X is the name, with or without its place. */
const FORMS = `
what is the chance of school closing tomorrow at X
what is the chance of a snow day tomorrow at X
what is the chance of school being closed on monday at X
what is the chance of no school jan 4 at X
What's the chance of a snow day at X tomorrow?
what are the chances of school being cancelled tomorrow at X
what are the chances X closes tomorrow
what are the chances that X will be closed tomorrow
what are the odds of X closing tomorrow
chances of a snow day at X
chance of snow day X
how likely is a snow day at X tomorrow
how likely is it that X closes tomorrow
snow day chance tomorrow X
snow day chance X
snow day odds X
snow day prediction for X
snow day calculator X
snow day at X tomorrow
will X close tomorrow
will X be closed on monday
will X have school tomorrow
will X have a snow day tomorrow
will X be delayed tomorrow
will X get a snow day tomorrow
will there be school at X tomorrow
will there be a snow day tomorrow at X
will school be closed tomorrow at X
will school be cancelled at X tomorrow
is there school tomorrow at X
is there a delay at X today
is school closed tomorrow at X
is school open at X today
does X have school tomorrow
does X have a delay
do we have school tomorrow at X
is X open
is X closed
Is X closed today?
is X closed tomorrow
is X closing tomorrow
is X on a 2 hour delay today
is X going to be closed tomorrow
is X having school tomorrow
is X closed because of snow
is X closed on january 4th
is X closed 1/4
did X have school today
should X be closed tomorrow
has X closed for tomorrow
are they closing X tomorrow
X snow day chance tomorrow
X snow day odds
X snow day
X chance of snow day tomorrow
X closed
X closed tomorrow
X delay today
X delayed
X no school tomorrow
X tomorrow
X closing status
X what are the chances of a snow day tomorrow
X is it closed tomorrow
school closed tomorrow X
no school tomorrow at X
tomorrow is X closed
please tell me if X is closed tomorrow
can you tell me if X will be closed tomorrow
hey is X closed tomorrow
when will X open
why is X closed today
`
  .trim()
  .split('\n');

describe('a question', () => {
  for (const [name, state] of [
    ['wrenwood high', null],
    ['Wrenwood High School, Two Rivers, MI', null],
    ['wrenwood high school two rivers', 'MI'],
  ] as const)
    it(`finds what "${name}" finds, however it is asked`, async () => {
      for (const form of FORMS)
        assert.deepEqual(
          await told(form.replace('X', name), state),
          ['one', 'Wrenwood High School, Two Rivers'],
          form,
        );
    });

  it('takes nothing from a name that has such words itself', async () => {
    const wrong: string[] = [];
    for (const [name, city, state] of [...SCHOOLS, ...DISTRICTS])
      for (const place of ['', `, ${city}, ${state}`]) {
        const [match, first] = await told(name + place);
        assert.notEqual(match, 'none', name + place);
        for (const form of FORMS) {
          const [asMatch, asFirst] = await told(form.replace('X', name + place));
          if (match !== asMatch || first !== asFirst) wrong.push(form.replace('X', name + place));
        }
      }
    assert.deepEqual(wrong, []);
  });

  it('may have the place after it', async () => {
    for (const text of [
      'is wrenwood high closed tomorrow in two rivers',
      'is wrenwood high closed tomorrow in two rivers mi',
      'wrenwood high snow day chance tomorrow two rivers mi',
      'will wrenwood high have school tomorrow in two rivers mi',
      'is wrenwood high in two rivers closed tomorrow',
    ])
      assert.deepEqual(await told(text), ['one', 'Wrenwood High School, Two Rivers'], text);
    assert.deepEqual(await told('is oak glen school closed tomorrow quenby mi'), [
      'one',
      'The Oak Glen School - Quenby Campus, Quenby',
    ]);
  });

  it('that names no school finds none, and has no name', async () => {
    for (const text of [
      'is school closed tomorrow',
      'what is the chance of a snow day tomorrow',
      'will there be school on monday?',
      'is my school closed today',
      'are schools closed tomorrow',
      'no school tomorrow',
      'are any schools closed in Michigan',
      'how does this work',
      'what time does school start tomorrow',
    ]) {
      const { match, name } = await ask(text);
      assert.deepEqual([match, name], ['none', null], text);
    }
    // One that is nowhere has.
    assert.equal((await ask('is nowhere middle closed tomorrow')).name, 'nowhere middle');
  });

  it('loses small words only where nothing fits with them', async () => {
    for (const text of [
      'yo is wrenwood high closed tmrw',
      'any word on wrenwood high closing tomorrow',
      'when does wrenwood high, two rivers go back to school',
    ])
      assert.deepEqual(await told(text), ['one', 'Wrenwood High School, Two Rivers'], text);
    // One word is left, and no school is called by the rest.
    assert.equal((await ask('so what about quenby')).name, null);
  });

  it('comes close with one letter of the name wrong, as the name alone does', async () => {
    assert.deepEqual(await told('what is the chance of a snow day tomorrow at wrenwod high'), [
      'close',
      'Wrenwood High School, Two Rivers',
    ]);
  });

  it('is read to its end or not at all', async () => {
    const long = `what is the chance of ${'x'.repeat(TEXT_MOST)}`;
    asked = 0;
    assert.equal((await ask(long)).match, 'none');
    assert.equal(asked, 0);
    // The question does not count as the name: this is over 120 letters.
    const polite =
      'hey can you please tell me what are the chances of school being cancelled tomorrow morning at ' +
      'Wrenwood High School, Two Rivers, Michigan?';
    assert.ok(polite.length > 120 && polite.length <= TEXT_MOST);
    assert.equal((await told(polite))[0], 'one');
  });
});

describe('the name in a question', () => {
  const name = (text: string): string | undefined => readings(text).names[0]?.name;

  it('is what is left', () => {
    for (const text of [
      'Is Wrenwood High closed today?',
      'is wrenwood high delayed tomorrow',
      'snow day chance for Wrenwood High',
      'Will there be school tomorrow at Wrenwood High?',
      'Wrenwood High closings',
    ]) {
      const { core, levels } = readAs(name(text)!);
      assert.deepEqual([core, levels], [['wrenwood'], 'H'], text);
    }
    assert.equal(name('Will Wrenwood High be closed tomorrow?'), 'Wrenwood High');
  });

  it('is kept where it looks like a question', () => {
    for (const text of [
      'Today',
      'Open School',
      'IS 392 Quenby',
      'Will Wrenwood High School',
      'Leaders of Tomorrow',
    ])
      assert.equal(name(text), text);
  });

  it('is without the word that is asked, but for a school that has it', async () => {
    assert.equal(name('is wrenwood high open today'), 'wrenwood high');
    assert.equal((await told('is meadow open'))[1], 'Meadow School, Quenby');
    assert.deepEqual(await told('is quenby virtual closed'), ['one', 'Quenby Virtual, Quenby']);
    assert.deepEqual(await told('snow day chance friday hollow high'), [
      'one',
      'Friday Hollow High School, Pine Hollow',
    ]);
  });

  it('has a level before a comma, whatever town is after it', () => {
    assert.equal(readAs(name('Wrenwood High, Valley Quenby')!).levels, 'H');
  });
});

describe('a school listed by its campus', () => {
  it('is as likely meant as another of its name, until a place is said', async () => {
    const both = [
      'several',
      'Oak Glen School, Pine Hollow',
      'The Oak Glen School - Quenby Campus, Quenby',
    ];
    for (const text of ['oak glen school', 'the oak glen school', 'is oak glen school closed'])
      assert.deepEqual(await told(text), both, text);
    for (const text of [
      'oak glen school, quenby',
      'oak glen school quenby mi',
      'oak glen school mi',
    ])
      assert.deepEqual(await told(text), ['one', both[2]], text);
    assert.deepEqual(await told('oak glen school', 'MI'), ['one', both[2]]);
    for (const text of ['oak glen school, pine hollow', 'oak glen school ohio'])
      assert.deepEqual(await told(text), ['one', both[1]], text);
  });

  it('is one of two in its town, unless the text says which', async () => {
    const both = [
      'several',
      'Creekside Academy - North Campus, Two Rivers',
      'Creekside Academy - South Campus, Two Rivers',
    ];
    for (const text of ['creekside academy', 'creekside academy, two rivers, mi'])
      assert.deepEqual(await told(text), both, text);
    for (const text of ['creekside academy south campus', 'creekside academy south, two rivers'])
      assert.deepEqual(await told(text), ['one', both[2]], text);
  });

  it('comes after the school that has the name, once its place is said', async () => {
    assert.equal((await told('bellmoor school'))[0], 'several');
    for (const text of ['bellmoor school, quenby', 'bellmoor school, quenby, mi'])
      assert.deepEqual(await told(text), ['one', 'Bellmoor School, Quenby'], text);
    assert.deepEqual(await told('bellmoor school upper school, quenby'), [
      'one',
      'Bellmoor School Upper School, Quenby',
    ]);
    assert.equal((await told('mill fork high'))[0], 'several');
    assert.deepEqual(await told('mill fork high, two rivers'), [
      'one',
      'Mill Fork High School, Two Rivers',
    ]);
  });

  it('is called without its part', () => {
    for (const [name, whole] of [
      ['The Oak Glen School - Quenby Campus', 'The Oak Glen School'],
      ['Oak Glen Academy-Quenby Campus', 'Oak Glen Academy'],
      ['Oak Glen School Quenby Campus', 'Oak Glen School'],
      ['Oak Glen North Campus', 'Oak Glen'],
      ['Oak Glen Academy - West', 'Oak Glen Academy'],
      ['Oak Glen Upper School', 'Oak Glen'],
      ['Oak Glen High (Continuation)', 'Oak Glen High'],
      ['Oak Glen School', null],
      ['North Campus', null],
      ['Upper School', null],
      ['Oak Glen-Quenby Elementary', null],
    ] as const)
      assert.equal(withoutPart(name), whole, name);
  });
});

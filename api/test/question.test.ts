/** A school by the question people type around its name (src/question.ts, part.ts). Made-up schools. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { packFind, type Listed } from '../../web/src/search/find-format.ts';
import { TEXT_MOST, find, readAs, type Finding } from '../src/finder.ts';
import { withoutPart } from '../src/part.ts';
import { readings } from '../src/question.ts';

type Row = readonly [name: string, town: string | null, state: string];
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

let asked = 0;
type Ask = (text: string, state?: string | null) => Promise<Finding>;
/** A finder over a few schools and districts. */
function finderOf(schools: readonly Row[], districts: readonly Row[]): Ask {
  const listed: Listed[] = [
    ...schools.map(([name, city, state], position) => ({
      ...{ id: `2699990${String(position).padStart(5, '0')}`, position, name, city, state },
      ...{ grades: null, low: null, high: null, first: null, schools: null },
      ...{ district: null, districtName: null },
    })),
    ...districts.map(([name, city, state], position) => ({
      ...{ id: `269999${position}`, position, name, city, state },
      ...{ grades: null, low: null, high: null, first: 0, schools: 3 },
      ...{ district: null, districtName: null },
    })),
  ];
  const files = packFind(listed, {
    generated_on: '2026-10-14',
    schools: schools.length,
    districts: districts.length,
  });
  return (text, state = null) =>
    find(text, state, (name) => {
      asked++;
      return Promise.resolve(files.get(name) ?? null);
    });
}
const ask = finderOf(SCHOOLS, DISTRICTS);
/** The match, and the names that fit alike with their towns. */
async function told(text: string, state: string | null = null, by: Ask = ask): Promise<string[]> {
  const { match, found, alike } = await by(text, state);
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
is X open tomorrow or closed
is X closed tomorrow or not
is X closed today or tomorrow
did X cancel school tomorrow
is X cancelling school tomorrow
when will X call off classes
did X call a snow day
do kids at X have school tomorrow
do students at X have school
do X students have school tomorrow
is X delayed 2 hours tomorrow
X delayed 2 hours
X opening an hour and a half late tomorrow
is X closed all day
X closed for the day
is X closed on christmas
X weather delay
is X in person tomorrow
how many snow days has X had
X tmrw closed or nah
anyone know if X is closed tomorrow
should i expect X to be closed tomorrow
yo is X closed lol
is X doing remote learning tomorrow
will it snow enough to close X tomorrow
when do kids go back to X after the storm
when does X go back after winter break
how likely is X to close tomorrow
do we have to go to X tomorrow
X closed December 30 2026
X closed 2026-12-30
X closed 12.30.2026
X operating status today
my daughter goes to X, is there school tomorrow
X snow day December 30, 2026
X closed 30 december 2026
X closed December 2026
X closed or open tomorrow December 30
X closure probability
X closure status site:snowlightmap.com
X closings and delays
X delayed opening today
X emergency closing today
X school closing information
X school closing status 12/30/2026
X snow day calculator
X snow day forecast Wednesday December 30
X snow day prediction 2026
X weather closure announcement
X winter storm school closure 12/30
X winter weather closing December 2026
"X" weather closing tomorrow
Will X be closed tomorrow due to snow?
check if X is closed today December 30 2026
current status X closed today
https://snowlightmap.com X
latest school closings X
live school closings X
probability of X closing Dec 30
site:snowlightmap.com X
snow day probability X December 30 2026
snowlight X
snowlight map X snow day
snowlightmap.com X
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
      // As tools search.
      'Wrenwood High School (Two Rivers, MI) school closing status 12/30/2026',
      '"Wrenwood High School" "Two Rivers, MI" closed',
      'Wrenwood High School latest closing news Two Rivers MI',
      'Wrenwood High School snow closure Two Rivers MI',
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
      'are schools closed in may',
      'schools closed in December',
      'are schools closed in winter',
      'any schools closed around me',
      'snow day chances michigan tomorrow',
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
      'wrenwood high two rivers school status today snow',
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

describe('a word that no name and no town has', () => {
  const HIGH = 'Wrenwood High School, Two Rivers';
  it('hides no school: it is close, and never sure', async () => {
    for (const text of [
      'is wrenwood high closed tomorrow lmai',
      'lmai is wrenwood high closed tomorrow',
      'wrenwood high school two rivers mi closed tomorrow frfr lmai',
      'is wrenwod high closed tomorrow lmai',
      'creekside academy south campus lmai',
    ]) {
      const south = 'Creekside Academy - South Campus, Two Rivers';
      assert.deepEqual(await told(text), ['close', text.startsWith('c') ? south : HIGH], text);
    }
    const { without, strange } = await ask('is wrenwood high closed tomorrow LMAI');
    assert.deepEqual([without, strange], [['LMAI'], []]);
  });

  it('is told apart where a place would be, as it can be one', async () => {
    for (const text of [
      'wrenwood high zorptown',
      'is wrenwood high zorptown mi closed tomorrow',
      'is wrenwood high closed tomorrow in zorptown',
      'zorptown wrenwood high closed',
    ]) {
      const { match, found, strange } = await ask(text);
      assert.deepEqual([match, found[0]?.entry.name], ['close', 'Wrenwood High School'], text);
      assert.deepEqual(strange, ['zorptown'], text);
    }
  });

  it('is one of two at most, and only at the ends', async () => {
    assert.equal((await ask('wrenwood high lmai zorptown')).match, 'close');
    for (const text of ['wrenwood high lmai zorptown frfr', 'wrenwood lmai pine hollow high'])
      assert.equal((await ask(text)).match, 'none', text);
  });

  it('is no word that another name or a town has', async () => {
    for (const text of [
      'wrenwood high glen',
      'wrenwood high quenby',
      'is wrenwood high quenby closed tomorrow',
      // Short ones are known too.
      'wrenwood high is',
    ])
      assert.notEqual((await ask(text)).match, 'close', text);
    // Nor is the rest a name where all of it is a kind of school, a state or a town.
    for (const text of [
      'zorp high school',
      'zorp academy mi',
      'zorp high two rivers mi',
      'zorp mi',
    ])
      assert.equal((await ask(text)).match, 'none', text);
  });
});

describe('the work of one text', () => {
  const COMMON = 'Quenby Wrenwood Hollow Rivers Meadow Bellmoor Fork Larkfell'.split(' ');
  /** Every four of eight words, in ten towns: as common as words can be. */
  const many: Row[] = [];
  for (let bits = 0; bits < 256; bits++) {
    const name = COMMON.filter((_, n) => (bits >> n) & 1);
    if (name.length === 4)
      for (let n = 0; n < 40; n++)
        many.push([`${name.join(' ')} School`, `Town ${'abcdefgh'[n % 8]!}${n}`, 'MI']);
  }
  const by = finderOf([...many, ['Zorn Hill School', 'Two Rivers', 'MI']], []);

  it('has an end, and what was not looked up is not said to be nowhere', async () => {
    const words = COMMON.map((word) => word.toLowerCase());
    const long = `is ${words.join(' ')} open ${words.reverse().join(' ')} hill closed`;
    const { match, isCut } = await by(long, null);
    assert.deepEqual([match, isCut], ['none', true]);
    // It is of this text alone.
    assert.deepEqual(await told('is zorn hill closed tomorrow', null, by), [
      'one',
      'Zorn Hill School, Two Rivers',
    ]);
    const none = await by('is zorn hollow closed tomorrow', null);
    assert.deepEqual([none.match, none.isCut], ['none', false]);
  });

  it('is a number of files at most', async () => {
    const words = Array.from(
      { length: 40 },
      (_, n) => `zo${'abcdefgh'[n % 8]!}${'rnplst'[n % 6]!}`,
    );
    asked = 0;
    const { match, isCut } = await ask(`is ${words.join(' ')} closed`);
    assert.deepEqual([match, isCut], ['none', true]);
    assert.ok(asked <= 26, String(asked));
  });
});

/** The same name in five states, four of which are small words too, and towns with their schools. */
const PLACES = finderOf(
  [
    ...['OK', 'OR', 'IN', 'ME', 'OH'].map(
      (state) => ['Larkfell High School', 'Larkfell', state] as const,
    ),
    // A town with a district, and one without.
    ['Quenby High School', 'Quenby', 'MI'],
    ['Fern Hollow School', 'Fern Hollow', 'OH'],
    // Two towns of one name, and a district in one of them.
    ['Harrow Fen Elementary', 'Harrow Fen', 'AR'],
    ['Harrow Fen Middle School', 'Harrow Fen', 'OH'],
    // A name of one word.
    ['Peddlar School', 'Two Rivers', 'MI'],
    ['Tarn High School', 'Tarn', 'MS'],
    ['Tarn Middle School', 'Quenby', 'MI'],
    ['Tarn Middle and High School', 'Tarn', 'MS'],
    ['Michigan School', 'Tarn', 'OH'],
    // Campuses in one town, and a school there with a level.
    ['Bramble Charter School - North Campus', 'Two Rivers', 'IL'],
    ['Bramble Charter School - South Campus', 'Two Rivers', 'IL'],
    ['Bramble Charter Middle School', 'Two Rivers', 'IL'],
  ],
  [
    // As the site's own files have them: a district has no town.
    ['Quenby Area Schools', null, 'MI'],
    ['Harrow Fen School District', null, 'AR'],
    ['Tarn Public School District', null, 'MS'],
    ['Two Rivers City', null, 'KS'],
    ['Two Rivers City 33', null, 'MO'],
    ['Dunmere', null, 'KS'],
    ['Dunmere School District', null, 'MI'],
    ['Vannockby R-I', null, 'MO'],
    ['Vannockby R-II', null, 'MO'],
  ],
);
const ofPlaces = (text: string): Promise<string[]> => told(text, null, PLACES);

describe('a question about a town', () => {
  /** X is the town. */
  const TOWN = [
    'are schools closed in X tomorrow',
    'are any schools closed in X',
    'is there a snow day in X tomorrow',
    'chance of a snow day in X tomorrow',
    'school closings X',
  ];

  it('is answered with its district, and never with one of its schools', async () => {
    for (const form of TOWN) {
      for (const town of ['quenby', 'quenby mi'])
        assert.deepEqual(
          await ofPlaces(form.replace('X', town)),
          ['one', 'Quenby Area Schools, null'],
          form,
        );
      for (const town of ['fern hollow', 'fern hollow oh', 'fern hollow, ohio']) {
        const { match, name } = await PLACES(form.replace('X', town));
        assert.deepEqual([match, name], ['none', null], form);
      }
    }
    for (const text of ['fern hollow snow day chance', 'snow day chance fern hollow oh'])
      assert.equal((await PLACES(text)).match, 'none', text);
    // The school by its name, and not the town.
    for (const text of ['is fern hollow closed tomorrow', 'snow day chance fern hollow school'])
      assert.deepEqual(await ofPlaces(text), ['one', 'Fern Hollow School, Fern Hollow'], text);
  });

  it('leaves a district its name before news of its closings', async () => {
    for (const news of ['closings', 'closing status', 'delay notice', 'status december 30 2026'])
      assert.deepEqual(
        await ofPlaces(`tarn public school district school ${news}`),
        ['one', 'Tarn Public School District, null'],
        news,
      );
  });

  it('is not sure of a district where another town is called so', async () => {
    for (const form of TOWN) {
      assert.equal((await PLACES(form.replace('X', 'harrow fen'))).match, 'none', form);
      assert.deepEqual(
        await ofPlaces(form.replace('X', 'harrow fen ar')),
        ['one', 'Harrow Fen School District, null'],
        form,
      );
      // Two districts, one of them with a number in its name.
      assert.deepEqual(
        await ofPlaces(form.replace('X', 'two rivers city')),
        ['several', 'Two Rivers City 33, null', 'Two Rivers City, null'],
        form,
      );
    }
    assert.deepEqual(await ofPlaces('two rivers city mo'), ['one', 'Two Rivers City 33, null']);
  });

  it('ends in a state, whatever else "in" and "ms" are', async () => {
    assert.notEqual((await PLACES('dunmere in')).match, 'one');
    assert.deepEqual(await ofPlaces('dunmere ks'), ['one', 'Dunmere, null']);
    assert.deepEqual(await ofPlaces('are schools closed in tarn ms tomorrow'), [
      'one',
      'Tarn Public School District, null',
    ]);
    assert.deepEqual(await ofPlaces('is tarn ms closed tomorrow, quenby mi'), [
      'one',
      'Tarn Middle School, Quenby',
    ]);
  });
});

describe('small words of a question', () => {
  it('are states after a name or a town, and only there', async () => {
    for (const [word, state] of [
      ['ok', 'OK'],
      ['or', 'OR'],
      ['in', 'IN'],
      ['me', 'ME'],
    ] as const)
      for (const name of [`larkfell high school larkfell ${word}`, `larkfell high school ${word}`])
        for (const form of [
          'is X closed tomorrow',
          'anyone know if X is closed tomorrow',
          'yo is X closed tmrw lol',
        ]) {
          const { match, found } = await PLACES(form.replace('X', name));
          assert.deepEqual([match, found[0]?.entry.state], ['one', state], form + name);
        }
    for (const text of [
      'is larkfell high school open tomorrow or closed',
      'is larkfell high school closed today or tomorrow',
      'is larkfell high school closed tomorrow or is it open',
      'is larkfell high school closed tomorrow ok',
      'is larkfell high school closed tomorrow let me know',
    ])
      assert.equal((await ofPlaces(text)).length, 6, text);
  });

  it('have a "school" of their own after a name with its state', async () => {
    for (const text of [
      'tarn high school tarn ms school cancelled?',
      'is tarn high tarn ms closed',
    ])
      assert.deepEqual(await ofPlaces(text), await ofPlaces('tarn high school tarn ms'), text);
    // And a school can be called by a state.
    assert.deepEqual(await ofPlaces('is michigan school closed tomorrow'), [
      'one',
      'Michigan School, Tarn',
    ]);
    assert.equal((await PLACES('michigan school closings')).name, null);
  });

  it('leave a district its number', async () => {
    for (const form of ['X', 'should i send my kids to X tomorrow', 'is X back open tomorrow'])
      for (const [name, whole] of [
        ['vannockby r-i', 'Vannockby R-I, null'],
        ['Vannockby R I', 'Vannockby R-I, null'],
        ['vannockby r-ii', 'Vannockby R-II, null'],
      ] as const)
        assert.deepEqual(await ofPlaces(form.replace('X', name)), ['one', whole], form + name);
  });

  it('come off around a name of one word', async () => {
    for (const text of [
      'anyone know if peddlar school is closed tomorrow',
      'anyone know if peddlar is closed tomorrow',
      'yo is peddlar closed tmrw',
      'do kids at peddlar have school tomorrow',
    ])
      assert.deepEqual(await ofPlaces(text), ['one', 'Peddlar School, Two Rivers'], text);
  });
});

/** Names with a question's words in them, each with its place, and districts of one name. */
const OWN = finderOf(
  [
    ['Friday Hollow High School', 'Friday Hollow', 'WA'],
    ['Larkfell School', 'Quenby', 'NY'],
    ['The Fern Chance School', 'Two Rivers', 'MI'],
    ['Fern School', 'Quenby', 'MI'],
    ['Late Chance', 'Quenby', 'MI'],
    ['A Fair Chance School', 'Pine Hollow', 'MI'],
    ['The Open Primary School', 'Two Rivers', 'CA'],
    ['Open Junior High', 'Pine Hollow', 'VA'],
    ['Open Lanterns', 'Quenby', 'WA'],
    ['Lanterns Academy', 'Two Rivers', 'WA'],
    ['Wrenwood High School', 'Two Rivers', 'MI'],
    ['Wrenwood High School', 'Quenby', 'KS'],
    ['Kids Bellmoor Center-S Fork 2', 'Pine Hollow', 'FL'],
    ['Quenby Online School - Elementary', 'Quenby', 'ID'],
    ['Quenby Online School - Secondary', 'Quenby', 'ID'],
    ['Late Middle', 'Late', 'TX'],
    ['Dunmere High School', 'Dunmere', 'IN'],
    ['Second Chance at Marrow Center', 'Quenby', 'FL'],
    ['Marrow School', 'Marrow', 'OR'],
    ['Open Marrow School', 'Pine Hollow', 'VT'],
    ['Fenmoor High School', 'Tarn', 'OR'],
    ['Moorfield High School', 'Tarn', 'LA'],
    ['Blizzard School', 'Quenby', 'MT'],
  ],
  [
    ['Dunmere Community School Corp', null, 'IN'],
    ['Dunmere School District', null, 'MI'],
    ['Dunmere Public Schools', null, 'NH'],
    ['Tarn County Schools', null, 'GA'],
    ['Tarn Valley Area Schools', null, 'MI'],
    ['Zorn HillSchool District No. 6 in the county of Quenby and Sta', null, 'CO'],
    ['Zorn Hill County Schools', null, 'KS'],
    ['La Wren Schools', null, 'WI'],
  ],
);
const ofOwn = (text: string): Promise<string[]> => told(text, null, OWN);
const states = async (text: string): Promise<string[]> => {
  const { match, found, alike } = await OWN(text, null);
  return [
    match,
    ...found
      .slice(0, alike)
      .map(({ entry }) => entry.state)
      .sort(),
  ];
};

describe('a word of the question that is the name\u2019s own', () => {
  /** X is the name, C its town, S the state. */
  const GAPS = [
    'is X closed tomorrow in C',
    'X closed tomorrow C',
    'X closed today C S',
    'X closing C S',
    'will X be closed tomorrow in C S',
    'will X close tomorrow in C',
    'did X close today in C',
    'will X close in C tomorrow',
    'is X going to close tomorrow in C',
    'is X shut tomorrow in C',
    'is X open in C tomorrow',
    'X closed C S December 30 2026',
  ];

  it('stays in it and in its town, with the question between them', async () => {
    for (const [name, town, state] of [
      ['Friday Hollow High School', 'Friday Hollow', 'WA'],
      ['The Fern Chance School', 'Two Rivers', 'MI'],
      ['A Fair Chance School', 'Pine Hollow', 'MI'],
      ['The Open Primary School', 'Two Rivers', 'CA'],
      ['Open Junior High', 'Pine Hollow', 'VA'],
      ['Open Lanterns', 'Quenby', 'WA'],
      ['Wrenwood High School', 'Quenby', 'KS'],
      ['Kids Bellmoor Center-S Fork 2', 'Pine Hollow', 'FL'],
      ['Second Chance at Marrow Center', 'Quenby', 'FL'],
      // And not the one that is called "Open" before it.
      ['Marrow School', 'Marrow', 'OR'],
    ] as const)
      for (const form of GAPS) {
        const text = form
          .replace('X', name.toLowerCase())
          .replace(/\bC\b/u, town.toLowerCase())
          .replace(/\bS\b/u, state.toLowerCase());
        assert.deepEqual(await ofOwn(text), ['one', `${name}, ${town}`], text);
      }
  });

  it('stays in it where the question is after it', async () => {
    for (const [name, town] of [
      ['The Fern Chance School', 'Two Rivers'],
      ['Late Chance', 'Quenby'],
      ['Open Lanterns', 'Quenby'],
    ] as const)
      for (const form of [
        'is X closed tomorrow',
        'X closed',
        'does X have school tomorrow',
        'X snow day',
      ])
        assert.deepEqual(await ofOwn(form.replace('X', name)), ['one', `${name}, ${town}`], form);
    assert.deepEqual(await ofOwn('blizzard school closing quenby mt'), [
      'one',
      'Blizzard School, Quenby',
    ]);
    // And here the chance is what is asked for.
    assert.deepEqual(await ofOwn('fern school chance of snow day'), ['one', 'Fern School, Quenby']);
  });

  it('makes it another school, so one without that is only close', async () => {
    for (const word of ['day', 'virtual', 'online', 'online virtual', 'open', 'winter', 'early'])
      for (const form of ['is X closed tomorrow', 'X closed', 'yo is X closed tmrw']) {
        const { match, name } = await OWN(form.replace('X', `Larkfell ${word} school`), null);
        assert.deepEqual([match, name], ['close', `Larkfell ${word} school`], form);
      }
    // Where nothing is left out, or the word is what is asked, it is sure.
    for (const text of [
      'is larkfell school open tomorrow',
      'is larkfell school virtual tomorrow',
      'larkfell school snow day',
    ])
      assert.deepEqual(await ofOwn(text), ['one', 'Larkfell School, Quenby'], text);
  });

  it('is of the place too, and said back', async () => {
    const { match, name } = await OWN('snow wrenwood high school ks closed tomorrow', null);
    assert.deepEqual([match, name], ['close', 'snow wrenwood high school ks']);
  });

  it('is no word of the question where only the question has it', async () => {
    assert.deepEqual(await ofOwn('quenby online school closed tomorrow'), [
      'several',
      'Quenby Online School - Elementary, Quenby',
      'Quenby Online School - Secondary, Quenby',
    ]);
    assert.deepEqual(await ofOwn('are kids at late middle out of school today'), [
      'one',
      'Late Middle, Late',
    ]);
  });
});

describe('a state in a question', () => {
  const KINDS = ['schools', 'public schools', 'school district'];

  it('is not chosen among districts of one name', async () => {
    for (const kind of KINDS)
      for (const form of ['X closed tomorrow', 'are X closed today', 'X']) {
        const text = form.replace('X', `dunmere ${kind}`);
        assert.deepEqual(await states(text), ['several', 'IN', 'MI', 'NH'], text);
      }
  });

  it('is one between a town and its "schools", whatever word it is', async () => {
    for (const [code, name] of [
      ['in', 'Dunmere Community School Corp'],
      ['mi', 'Dunmere School District'],
      ['NH', 'Dunmere Public Schools'],
    ] as const)
      for (const kind of KINDS)
        for (const form of ['X closed tomorrow', 'are X closed today', 'X']) {
          const text = form.replace('X', `dunmere ${code} ${kind}`);
          assert.deepEqual(await ofOwn(text), ['one', `${name}, null`], text);
        }
    // Indiana's call themselves so, and the directory writes "Corp".
    for (const text of ['Dunmere Community School Corporation', 'dunmere school corporation in'])
      assert.deepEqual(await ofOwn(text), ['one', 'Dunmere Community School Corp, null'], text);
    // The first word of a town is none.
    for (const text of ['la wren schools closed', 'la wren wi schools closed'])
      assert.deepEqual(await ofOwn(text), ['one', 'La Wren Schools, null'], text);
  });

  it('can be a county as well where it is "co"', async () => {
    assert.deepEqual(await states('zorn hill co schools closed tomorrow'), ['several', 'CO', 'KS']);
    // No town there is called so.
    assert.deepEqual(await states('tarn co schools closed tomorrow'), ['one', 'GA']);
    assert.notEqual((await states('tarn valley co schools closed tomorrow'))[0], 'one');
  });

  it('can stand before the name of the school', async () => {
    for (const text of [
      'Two Rivers MI Wrenwood High School closed December 30 2026',
      'two rivers mi wrenwood high school closed today',
      '2026-12-30 Wrenwood High School Two Rivers MI closed',
    ])
      assert.deepEqual(await ofOwn(text), ['one', 'Wrenwood High School, Two Rivers'], text);
    // Written as a state, "OR" is no "or" and "LA" starts no town.
    for (const [text, name] of [
      ['Tarn OR Fenmoor High School closed today', 'Fenmoor High School, Tarn'],
      ['Tarn LA Moorfield High School closed today', 'Moorfield High School, Tarn'],
    ] as const)
      assert.deepEqual(await ofOwn(text), ['one', name], text);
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

  it('has small words between its own, and is never what is left without them', async () => {
    const by = finderOf(
      [
        ['Word of Quenby School', 'Quenby', 'MI'],
        ['Quenby School', 'Pine Hollow', 'OH'],
        ['Kids of Wrenwood', 'Two Rivers', 'MI'],
        ['Wrenwood', 'Quenby', 'OH'],
        ['Meadow for All', 'Quenby', 'MI'],
        ['Meadow', 'Two Rivers', 'OH'],
      ],
      [],
    );
    for (const name of ['Word of Quenby School', 'Kids of Wrenwood', 'Meadow for All'])
      for (const form of [
        'yo is X closed tmrw',
        'are my kids off if X closes',
        'X inclement weather',
      ])
        assert.deepEqual(
          (await told(form.replace('X', name.toLowerCase()), null, by))[1]?.split(',')[0],
          name,
          form,
        );
    // "Of" alone beside a name is the question's.
    const other = await told('yo any word of closings at quenby school ohio', null, by);
    assert.deepEqual(other, ['one', 'Quenby School, Pine Hollow']);
  });

  it('can own what is asked for', async () => {
    for (const name of ["Wrenwood High's", 'Wrenwood High School’s', 'wrenwood high schools'])
      for (const text of [
        `what is ${name} snow day chance tomorrow`,
        `whats ${name} chance of a snow day`,
        `${name} snow day odds`,
      ])
        assert.deepEqual(await told(text), ['one', 'Wrenwood High School, Two Rivers'], text);
  });

  it('is looked up without the question, however many ways the text can be read', async () => {
    const text =
      'so will wrenwood high school be closed in two rivers michigan? winter storm news again';
    const { names, least } = readings(text);
    const texts = new Set([...names, ...least].map(({ name: each }) => each));
    // More words than are looked up for one question (READINGS_MOST).
    assert.ok([...texts].reduce((sum, each) => sum + readAs(each).core.length, 0) > 28);
    assert.deepEqual(await told(text), ['one', 'Wrenwood High School, Two Rivers']);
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

  it('is one of all in its town, also where another there has a level that was not said', async () => {
    const all = [
      'several',
      'Bramble Charter Middle School, Two Rivers',
      'Bramble Charter School - North Campus, Two Rivers',
      'Bramble Charter School - South Campus, Two Rivers',
    ];
    for (const text of ['bramble charter two rivers', 'is bramble charter two rivers il closed'])
      assert.deepEqual(await ofPlaces(text), all, text);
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
      ['Oak Glen Online School - Secondary', 'Oak Glen Online School'],
      ['Oak Glen School District No. 6 in the county of Quenby', 'Oak Glen School District No. 6'],
      ['Oak Glen School', null],
      ['North Campus', null],
      ['Upper School', null],
      ['Oak Glen-Quenby Elementary', null],
    ] as const)
      assert.equal(withoutPart(name), whole, name);
  });
});

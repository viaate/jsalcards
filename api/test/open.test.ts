/**
 * The API for other people's programs, asked as they ask it (docs/open-api.md, src/open/): every
 * kind of answer and every error, where the data comes from, how new it is, and the brakes.
 *
 * open-golden.json holds one answer of each kind and one error of each code, as the real routes
 * give them; the page for developers takes its example from it. After a change that is meant:
 *   GOLDEN=write node --test test/open.test.ts
 * What was promised for version 1 (PROMISED below) is not written again: fields may be added, and
 * a field that is there never goes, changes its name or its type.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { build } from 'esbuild';
import { ORIGIN, type Api } from './harness.ts';
import {
  CLOSINGS,
  NAMES,
  PARTS,
  SCHOOLS,
  SITE_LIST,
  STAMP,
  closings,
  districtAddress,
  everAsked,
  forecast,
  moduleOf,
  ms,
  schoolAddress,
  startWorld,
  stateAddress,
  wordAddress,
  type Asker,
  type Row,
  type World,
} from './open-world.ts';

const MINUTE = 60_000;
const AT = '2027-01-12T11:01:54Z';
const READ = '2027-01-12T11:00:41Z';
const TUESDAY = '2027-01-12';
const PINE = SCHOOLS.filter(({ district }) => district === '2699990').map(({ id }) => id);

/** A snowy Tuesday: a district closed but for one school, and an academy that starts late. */
const SNOW = {
  [TUESDAY]: [
    ...PINE.slice(0, 11).map((id): Row => ({ id, status: 0, reason: 0, announced: 46 })),
    { id: 'Z9999901', status: 1, reason: null, announced: 40, shift: 120, clock: 630 },
    { id: '269999100002', status: 2, reason: 1, announced: 12 },
  ],
} as const satisfies Record<string, readonly Row[]>;

let world: World;
let api: Api;
before(async () => {
  world = await startWorld();
  api = world.api;
});
after(() => api.close());

const ask = (who: Asker, question: string, at: number | string) =>
  world.ask(question, { key: who.key, at });

/** Runs `work` with these closings, then with a quiet reading again. */
async function with_<T>(file: World['host']['closings'], work: () => Promise<T>): Promise<T> {
  world.host.closings = file;
  try {
    return await work();
  } finally {
    world.host.closings = null;
    world.host.odd.clear();
  }
}

// --- One answer of each kind ----------------------------------------------------------------------

interface Example {
  readonly ask: string;
  readonly status: number;
  readonly answer: Record<string, unknown>;
}

const FILE = new URL('open-golden.json', import.meta.url);
const golden = (): Record<string, Example> => JSON.parse(readFileSync(FILE, 'utf8'));

/** What version 1 promises: these fields, always there, of these types. */
const DAY = {
  day: 'string',
  which: 'string',
  known_from: 'string|null',
} as const;
const FACTS = {
  status: 'string',
  reason: 'string|null',
  posted_at: 'string|null',
  minutes: 'number|null',
  time: 'string|null',
} as const;
const COUNTS = {
  closed: 'number',
  delayed: 'number',
  remote: 'number',
  early_dismissal: 'number',
} as const;
const FOOT = {
  read_at: 'string',
  age_seconds: 'number',
  late: 'boolean',
  next_due: 'string|null',
  'not_known[]': 'string',
  'calls.cost': 'number',
  'calls.used': 'number',
  'calls.left': 'number',
  'calls.starts_over': 'string',
  credit: 'string',
  link: 'string',
} as const;
const under = (path: string, fields: Readonly<Record<string, string>>) =>
  Object.fromEntries(Object.entries(fields).map(([name, type]) => [`${path}.${name}`, type]));
const PROMISED: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'one school': {
    'school.id': 'string',
    'school.name': 'string',
    'school.city': 'string|null',
    'school.state': 'string',
    'school.district.id': 'string',
    'school.district.name': 'string',
    ...under('days[]', { ...DAY, ...FACTS }),
    ...FOOT,
  },
  'one district': {
    'district.id': 'string',
    'district.name': 'string',
    'district.state': 'string|null',
    'district.schools': 'number',
    ...under('days[]', { ...DAY, ...FACTS }),
    ...under('days[].counts', { ...COUNTS, no_report: 'number' }),
    ...under('days[].schools[]', { id: 'string', name: 'string', status: 'string' }),
    ...FOOT,
  },
  'one state': {
    state: 'string',
    ...under('days[]', DAY),
    ...under('days[].totals', COUNTS),
    ...under('days[].districts[]', {
      id: 'string',
      name: 'string',
      schools: 'number',
      ...COUNTS,
      ...FACTS,
    }),
    ...under('days[].schools[]', { id: 'string', name: 'string', city: 'string|null', ...FACTS }),
    ...FOOT,
  },
  'find an id': {
    ...under('districts[]', { id: 'string', name: 'string' }),
    ...under('schools[]', {
      id: 'string',
      name: 'string',
      city: 'string|null',
      grades: 'string|null',
    }),
    more: 'boolean',
    'calls.cost': 'number',
    'calls.used': 'number',
    'calls.left': 'number',
    'calls.starts_over': 'string',
    'finds.used': 'number',
    'finds.left': 'number',
    'finds.starts_over': 'string',
  },
  'my calls': {
    plan: 'string',
    'calls.used': 'number',
    'calls.limit': 'number',
    'calls.left': 'number',
    'calls.starts_over': 'string',
    a_minute: 'number',
    'finds.used': 'number',
    'finds.limit': 'number',
    'finds.left': 'number',
    'finds.starts_over': 'string',
  },
};

/** The values at a path such as "days[].counts.closed"; a list or an object that is null has none. */
function valuesAt(value: unknown, path: string): unknown[] {
  let values: unknown[] = [value];
  for (const part of path.split('.')) {
    const [name = '', list] = part.split('[]');
    values = values
      .filter((each) => each !== null)
      .map((each) => {
        assert.ok(typeof each === 'object' && each !== null && name in each, `${path}: no ${name}`);
        return (each as Record<string, unknown>)[name];
      });
    if (list !== undefined) values = values.flat();
  }
  return values;
}

describe('the answers', () => {
  let made: Record<string, Example>;
  before(async () => {
    made = {};
    const steps: readonly [name: string, ask: string, at?: string][] = [
      ['one school', `closings?school=${PINE[0]}`],
      ['one school of its own', 'closings?school=Z9999901&day=today'],
      ['one district', 'closings?district=2699990&day=today'],
      ['one state', 'closings?state=mi'],
      [
        'a day that is too early',
        `closings?school=${PINE[0]}&day=next_school_day`,
        '2027-01-15T17:01:54Z',
      ],
      ['find an id', 'find?name=pine+hollow&state=mi'],
      ['my calls', 'usage'],
    ];
    const who = await world.asker('2027-01-12T11:00:00Z');
    await with_(closings(READ, SNOW), async () => {
      for (const [name, question, at = AT] of steps) {
        if (at !== AT) world.host.closings = null;
        const r = await ask(who, question, at);
        made[name] = { ask: `/open/v1/${question}`, status: r.status, answer: r.body };
        world.host.closings = closings(READ, SNOW);
      }
    });
    // The plan of the admin's own account, which has no limit and the chance.
    const owner = await world.owner(AT);
    world.host.forecast = forecast('2027-01-12T10:40:00Z', [TUESDAY, '2027-01-13'], {
      '2699990': {
        zone: 'America/Detroit',
        days: [
          [0.93, 0.05],
          [0.41, 0.2],
        ],
      },
      '2699997': { zone: 'America/Detroit', days: [[0.38, 0.25], null] },
    });
    await with_(closings(READ, SNOW), async () => {
      for (const [name, question] of [
        ['a chance', 'chance?district=2699997'],
        ['no chance, and why', `chance?school=Z9999902`],
        ['no limit', 'usage'],
      ] as const) {
        const r = await ask(owner, question, AT);
        made[name] = { ask: `/open/v1/${question}`, status: r.status, answer: r.body };
      }
    });
    // One error of each code, each asked by an account of its own.
    const plain: Record<string, [question: string, key?: string | null]> = {
      no_such_path: ['schools'],
      only_get: ['closings?state=mi'],
      key_in_address: ['closings?state=mi&key=abc'],
      no_key: ['closings?state=mi', null],
      wrong_key: ['closings?state=mi', 'snow_something'],
      bad_question: ['closings?schol=269999000001'],
      not_covered: ['closings?state=ak'],
      bad_day: ['closings?state=mi&day=2027-01-16'],
      not_in_plan: ['chance?state=mi'],
      no_such_school: ['closings?school=269999000999'],
      no_such_district: ['closings?district=2699998'],
    };
    const change = (sql: string) => async (id: string) => void (await api.sql(sql, id));
    const spent: Record<string, [question: string, (userId: string) => Promise<void>]> = {
      key_stopped: [
        'closings?state=mi',
        change('UPDATE open_keys SET stopped = 1 WHERE user_id = ?'),
      ],
      too_fast: [
        'closings?state=mi',
        change(
          `UPDATE open_accounts SET in_minute = 10, minute = ${Math.floor(ms(AT) / MINUTE)} WHERE user_id = ?`,
        ),
      ],
      month_used_up: [
        'closings?state=mi',
        change('UPDATE open_accounts SET used = 100 WHERE user_id = ?'),
      ],
      finds_used_up: [
        'find?name=pine&state=mi',
        change("UPDATE open_accounts SET finds = 50, day = '2027-01-12' WHERE user_id = ?"),
      ],
      all_used_today: [
        'closings?state=mi',
        async () =>
          void (await api.sql("UPDATE open_days SET asks = 1000 WHERE day = '2027-01-12'")),
      ],
    };
    const failing: Record<string, World['host']['closings']> = {
      too_many_today: ' '.repeat(81_921),
      updating: closings(READ, SNOW, { ...STAMP, generated_on: '2026-12-01' }),
      no_fresh_data: closings('2027-01-12T08:00:41Z', SNOW),
      try_again: 502,
    };
    for (const [code, [question, key]] of Object.entries(plain)) {
      const own = await world.asker(AT);
      const r = await world.ask(question, {
        key: key === undefined ? own.key : key,
        at: AT,
        method: code === 'only_get' ? 'POST' : 'GET',
        ip: `198.51.100.${Object.keys(made).length}`,
      });
      made[code] = {
        ask: `${code === 'only_get' ? 'POST ' : ''}/open/v1/${question}`,
        status: r.status,
        answer: r.body,
      };
    }
    for (const [code, [question, set]] of Object.entries(spent)) {
      const own = await world.asker(AT);
      await set(own.userId);
      const r = await ask(own, question, AT);
      made[code] = { ask: `/open/v1/${question}`, status: r.status, answer: r.body };
    }
    await api.sql("UPDATE open_days SET asks = 20 WHERE day = '2027-01-12'");
    for (const [code, file] of Object.entries(failing)) {
      const own = await world.asker(AT);
      const question = 'closings?state=mi&fresh=now';
      const r = await with_(file, () => ask(own, question, AT));
      made[code] = { ask: `/open/v1/${question}`, status: r.status, answer: r.body };
    }
    if (process.env.GOLDEN === 'write') writeFileSync(FILE, `${JSON.stringify(made, null, 2)}\n`);
  });

  it('are the ones written down', () => {
    assert.deepEqual(made, golden());
  });

  it('hold every field that was promised, with its type', () => {
    for (const [name, fields] of Object.entries(PROMISED))
      for (const [path, types] of Object.entries(fields)) {
        const values = valuesAt(made[name]!.answer, path);
        assert.ok(values.length > 0, `${name}: nothing at ${path}`);
        for (const value of values)
          assert.ok(
            types.split('|').includes(value === null ? 'null' : typeof value),
            `${name}: ${path} is ${JSON.stringify(value)}`,
          );
      }
  });

  it('have an example of every error, with what to do and nothing else', async () => {
    const text = readFileSync(new URL('../src/open/errors.ts', import.meta.url), 'utf8');
    const table = /const STATUS = \{([^}]*)\}/.exec(text)![1]!;
    const codes = [...table.matchAll(/^ {2}(\w+): (\d+),$/gm)];
    assert.equal(codes.length, 20);
    for (const [, code, status] of codes) {
      const { status: given, answer } = golden()[code!]!;
      assert.equal(given, Number(status), code);
      const { error, message, help, retry_after, ...others } = answer;
      assert.deepEqual([error, help, others], [code, 'https://snowlightmap.com/developers/', {}]);
      assert.match(String(message), /^[A-Z].*(?:[.?]|https:\/\/snowlightmap\.com)$/);
      assert.equal(retry_after !== undefined, given === 429 || given === 503, code);
    }
  });

  it('are the ones docs/open-api.md shows, with every error in its table', () => {
    const docs = readFileSync(new URL('../../docs/open-api.md', import.meta.url), 'utf8');
    const example = /An answer:\n\n```json\n(.*?)```/s.exec(docs)![1]!;
    assert.deepEqual(JSON.parse(example), golden()['one school']!.answer);
    const chance = /The chance answers:\n\n```json\n(.*?)```/s.exec(docs)![1]!;
    assert.deepEqual(JSON.parse(chance), golden()['a chance']!.answer);
    const rows = [...docs.matchAll(/^\| ([45]\d\d) \|([^|]*)\|/gm)].flatMap(([, status, codes]) =>
      [...codes!.matchAll(/`(\w+)`/g)].map(([, code]) => [code, Number(status)]),
    );
    const errors = Object.entries(golden()).filter(([, { status }]) => status !== 200);
    assert.deepEqual(rows.sort(), errors.map(([code, { status }]) => [code, status]).sort());
  });

  it('never say open where nobody reported, and never who did', () => {
    const text = JSON.stringify(
      Object.values(made).map(({ answer }) => ({ ...answer, help: undefined, message: undefined })),
    );
    assert.doesNotMatch(text, /"open"/i);
    assert.doesNotMatch(text, /manual|details|source|station|snow_/i);
  });
});

// --- What can be asked -----------------------------------------------------------------------------

describe('a question', () => {
  it('is one thing, in the form our links have it', async () => {
    const who = await world.asker('2027-02-01T12:00:00Z');
    let at = ms('2027-02-01T12:00:00Z');
    const say = async (question: string) => {
      const r = await ask(who, question, (at += 11 * MINUTE));
      return [r.status, r.body.error, r.body.message];
    };
    const one = 'Ask for one thing: school, district or state.';
    const cases: [string, number, string, string][] = [
      ['closings', 400, 'bad_question', one],
      ['closings?day=today', 400, 'bad_question', one],
      ['closings?school=269999000001&state=mi', 400, 'bad_question', one],
      [
        'closings?schol=269999000001',
        400,
        'bad_question',
        'We do not know schol. Did you mean school?',
      ],
      ['closings?State=mi', 400, 'bad_question', 'We do not know State. Did you mean state?'],
      [
        'closings?state=mi&date=today',
        400,
        'bad_question',
        'We do not know date. Did you mean day?',
      ],
      [
        'closings?state=mi&zip=48104',
        400,
        'bad_question',
        'We do not know zip. This address takes school, district, state, day and fresh.',
      ],
      // Too short to be a slip of anything.
      [
        'find?q=pine&state=mi',
        400,
        'bad_question',
        'We do not know q. This address takes name and state.',
      ],
      [
        'closings?state=mi&%3Cb%3E=1',
        400,
        'bad_question',
        'We do not know one of the names in this address. This address takes school, district, state, day and fresh.',
      ],
      ['closings?state=mi&state=oh', 400, 'bad_question', 'Send state once.'],
      [
        'closings?state=michigan',
        400,
        'bad_question',
        'A state is its two letters, for example mi.',
      ],
      ['closings?state=zz', 400, 'bad_question', 'A state is its two letters, for example mi.'],
      ['closings?state=', 400, 'bad_question', 'A state is its two letters, for example mi.'],
      ['closings?district=269999', 400, 'bad_question', 'A district’s id is 7 digits.'],
      [
        'closings?school=2699990',
        400,
        'bad_question',
        'A school’s id is 12 digits, or 8 letters and digits for a private school.',
      ],
      ['closings?state=mi&fresh=yes', 400, 'bad_question', 'fresh can only be now.'],
      [
        'closings?state=mi&day=tomorrow',
        400,
        'bad_question',
        'day can be today, next_school_day or a date such as 2027-01-12.',
      ],
      [
        'find?name=pine',
        400,
        'bad_question',
        'Send a name of 3 letters or more and a state, for example name=pine+hollow&state=mi.',
      ],
      [
        'find?name=p.i&state=mi',
        400,
        'bad_question',
        'Send a name of 3 letters or more and a state, for example name=pine+hollow&state=mi.',
      ],
      [
        `find?name=${'x'.repeat(81)}&state=mi`,
        400,
        'bad_question',
        'Send a name of 3 letters or more and a state, for example name=pine+hollow&state=mi.',
      ],
      [
        'usage?plan=free',
        400,
        'bad_question',
        'We do not know plan. This address takes no parameters.',
      ],
      ...[
        'closings?state=hi',
        'closings?state=PR',
        'closings?district=0299990',
        'closings?school=159999000001',
        'find?name=pine&state=ak',
      ].map((question): [string, number, string, string] => [
        question,
        400,
        'not_covered',
        'We read the 48 states and Washington, DC.',
      ]),
    ];
    for (const [question, ...answer] of cases)
      assert.deepEqual(await say(question), answer, question);
    assert.equal(
      (await api.sql('SELECT used FROM open_accounts WHERE user_id = ?', who.userId))[0].used,
      0,
    );
    // Forms that work as well as the usual one.
    for (const question of [
      'closings?state=MI',
      'closings?state=%20mi%20',
      'closings?state=dc',
      'closings?school=z9999901',
      'closings?district=5999990',
    ]) {
      if (question.endsWith('dc'))
        world.host.odd.set(
          stateAddress('dc'),
          JSON.stringify({
            v: 1,
            directory: STAMP,
            state: 'DC',
            districts: { gap: [], count: [], ids: '', names: '' },
            others: { at: [], ids: '', names: '', cities: '' },
          }),
        );
      const r = await ask(who, question, (at += 11 * MINUTE));
      assert.equal(r.status, 200, `${question}: ${JSON.stringify(r.body)}`);
    }
    world.host.odd.clear();
  });

  it('is about today or the next school day, by the place’s own date', async () => {
    const who = await world.asker('2027-02-03T04:30:00Z');
    // 11:30 PM on Tuesday in New York, 8:30 PM in California.
    const at = ms('2027-02-03T04:30:00Z');
    const days = async (question: string, now: number = at) =>
      (await ask(who, `closings?${question}`, now)).body.days?.map((day: any) => day.day);
    assert.deepEqual(await days('state=mi'), ['2027-02-02', '2027-02-03']);
    assert.deepEqual(await days('state=mi&day=today'), ['2027-02-02']);
    assert.deepEqual(await days('state=mi&day=next_school_day'), ['2027-02-03']);
    assert.deepEqual(await days('state=mi&day=2027-02-03'), ['2027-02-03']);
    const half = at + 40 * MINUTE;
    for (const [question, today] of [
      ['state=mi', '2027-02-03'],
      [`school=${PINE[0]}`, '2027-02-03'],
      ['school=Z9999901', '2027-02-03'],
      ['district=2199990', '2027-02-03'],
      ['district=5999990', '2027-02-02'],
      ['school=Z9999903', '2027-02-02'],
      ['district=0699990', '2027-02-02'],
    ] as const)
      assert.equal((await days(question, half))[0], today, question);
    const r = await ask(who, 'closings?school=Z9999903&day=2027-02-04', half + MINUTE);
    assert.deepEqual(
      [r.status, r.body.message],
      [400, 'Ask for today (2027-02-02) or next_school_day (2027-02-03).'],
    );
  });

  it('can be asked with the key only in its header', async () => {
    const at = '2027-02-04T12:00:00Z';
    const { key } = await world.asker(at);
    let ip = 0;
    const say = async (question: string, headers: Record<string, string>) => {
      const r = await api.call('GET', `/open/v1/${question}`, {
        origin: null,
        ip: `192.0.2.${(ip += 1)}`,
        headers: { 'X-Test-Now': String(ms(at)), ...headers },
      });
      return r.body.error as string | undefined;
    };
    const right = { Authorization: `Bearer ${key}` };
    assert.equal(await say('usage', right), undefined);
    assert.equal(await say('usage', { Authorization: `bearer  ${key} ` }), undefined);
    assert.equal(await say('usage', {}), 'no_key');
    assert.equal(await say('usage', { Authorization: key }), 'no_key');
    assert.equal(await say('usage', { Authorization: `Basic ${key}` }), 'no_key');
    assert.equal(await say('usage', { Authorization: `Bearer ${key.toUpperCase()}` }), 'wrong_key');
    for (const name of ['key', 'api_key', 'apikey', 'API_KEY', 'token', 'access_token', 'state'])
      for (const headers of [right, {}])
        assert.equal(await say(`closings?${name}=${key}`, headers), 'key_in_address', name);
    for (const name of ['key', 'token'])
      assert.equal(await say(`closings?${name}=abc`, right), 'key_in_address');
  });

  it('with another method, or at another address, says what works', async () => {
    const at = '2027-02-04T13:00:00Z';
    const { key } = await world.asker(at);
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const r = await world.ask('closings?state=mi', { key, at, method });
      assert.deepEqual([r.status, r.body.error], [405, 'only_get']);
      assert.equal(r.headers.get('Allow'), 'GET, OPTIONS');
    }
    for (const path of ['', 'closings/', 'closing', 'v1/closings', 'keysmith', 'administrator'])
      assert.equal((await world.ask(path, { key, at })).body.error, 'no_such_path', path);
  });
});

describe('finding an id', () => {
  it('fits a name as people say it, districts and schools alike, and says when there is more', async () => {
    const at = ms('2027-02-05T12:00:00Z');
    const who = await world.asker(at);
    const find = async (name: string, state = 'mi') => {
      const r = await ask(who, `find?name=${encodeURIComponent(name)}&state=${state}`, at);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      return [
        r.body.districts.map((each: any) => each.name),
        r.body.schools.map((each: any) => each.name),
        r.body.more,
      ];
    };
    // Six districts have it: those that start with it come first, "The" or not.
    assert.deepEqual((await find('Pine Hollow'))[0], [
      'Pine Hollow Area Schools',
      'The Pine Hollow Lakes Schools',
      'Upper Pine Hollow Schools',
      'North Pine Hollow Schools',
      'East Pine Hollow Schools',
    ]);
    // What has just that name comes first, then what has a word more.
    assert.deepEqual(await find('the pine lakes'), [
      ['The Pine Hollow Lakes Schools'],
      ['The Pine Lakes School'],
      false,
    ]);
    // As people say it: another word for the level, a slip, the town after it.
    assert.equal((await find('creekside C elem Pine Holow'))[1][0], 'Creekside C Elementary');
    // Half a name is looked for by its start.
    assert.deepEqual((await find('Pine Hol'))[1], [
      'Pine Hollow Elementary',
      'Pine Hollow Middle School',
      'Pine Hollow High School',
      'Pine Hollow Montessori',
    ]);
    assert.deepEqual(await find('  QUIET-lake! '), [
      ['Quiet Lake Schools'],
      ['Quiet Lake Elementary', 'Quiet Lake High'],
      false,
    ]);
    // A district with schools on both sides of a line is one, in each state.
    assert.deepEqual(await find('two rivers'), [
      ['Two Rivers Schools'],
      ['Two Rivers Elementary', 'Two Rivers Middle', 'Two Rivers High'],
      false,
    ]);
    assert.deepEqual(await find('two rivers', 'wi'), [
      ['Two Rivers Schools'],
      ['Two Rivers West'],
      false,
    ]);
    // Nine schools are called so: eight are named.
    const [, creekside, more] = await find('Creekside');
    assert.deepEqual([creekside.length, more], [8, true]);
    assert.deepEqual(await find('zzz'), [[], [], false]);
    // Nothing of what a line and the next one share.
    assert.deepEqual(await find('schoolsupper'), [[], [], false]);
  });

  it('takes half a word as a start before it does without it', async () => {
    const at = ms('2027-02-05T12:30:00Z');
    const who = await world.asker(at);
    const schools = async (name: string) => {
      const { body } = await ask(who, `find?name=${encodeURIComponent(name)}&state=mi`, at);
      return [body.districts.length, body.schools.map((each: any) => each.name)];
    };
    assert.deepEqual(await schools('Two Rivers Midd'), [0, ['Two Rivers Middle']]);
    assert.deepEqual(await schools('Quiet Lake zorp'), [
      1,
      ['Quiet Lake Elementary', 'Quiet Lake High'],
    ]);
  });

  it('never tells a status, and asks the site alone', async () => {
    const at = ms('2027-02-05T13:00:00Z');
    const who = await world.asker(at);
    world.host.look();
    const r = await with_(closings('2027-02-05T12:58:00Z', {}), () =>
      ask(who, 'find?name=pine+hollow&state=mi', at),
    );
    assert.doesNotMatch(JSON.stringify(r.body), /status|closed|chance|url|link/);
    assert.ok(world.host.look().every((url) => url.startsWith('https://snowlightmap.com/')));
  });

  it('that a host does not answer is not counted', async () => {
    const at = ms('2027-02-05T14:00:00Z');
    const who = await world.asker(at);
    // A word nobody asked for yet: no copy of its file is kept.
    world.host.odd.set(wordAddress('harbor'), 500);
    const r = await ask(who, 'find?name=harbor+light&state=ca', at);
    assert.deepEqual([r.status, r.body.error, r.rows[1]], [503, 'try_again', 0]);
    world.host.odd.clear();
    assert.equal((await ask(who, 'usage', at)).body.finds.used, 0);
  });
});

// --- Where it comes from -------------------------------------------------------------------------

describe('the closings', () => {
  const quiet = {
    generated: (at: number) => new Date(at - 73_000).toISOString().replace('.000', ''),
  };

  it('are asked for once a minute, and at once with fresh=now', async () => {
    const at = ms('2027-02-06T12:00:00Z');
    const who = await world.asker(at);
    await with_(closings(quiet.generated(at), {}), async () => {
      const question = `closings?school=${PINE[0]}`;
      const asked = async (more = '', now = at) => {
        world.host.asked.length = 0;
        const r = await ask(who, question + more, now);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        return world.host.asked
          .filter(({ url }) => url === CLOSINGS)
          .map(({ etag, answered }) => [etag !== null, answered]);
      };
      assert.deepEqual(await asked(), [[true, 200]]);
      assert.deepEqual(await asked(), []);
      assert.deepEqual(await asked('', at + 59_999), []);
      // Nothing new: the host says so in a line, and the copy is good for another minute.
      assert.deepEqual(await asked('&fresh=now', at + 59_999), [[true, 304]]);
      assert.deepEqual(await asked('', at + 119_000), []);
      assert.deepEqual(await asked('', at + 120_000), [[true, 304]]);
      // A new reading is told at once to whoever asks for it, and then to everybody.
      world.host.closings = closings(quiet.generated(at + 5 * MINUTE), {
        '2027-02-06': [{ id: PINE[0]!, status: 0 }],
      });
      const now = at + 121_000;
      assert.equal((await ask(who, question, now)).body.days[0].status, 'no_report');
      const fresh = await ask(who, `${question}&fresh=now`, now);
      assert.equal(fresh.body.days[0].status, 'closed');
      assert.equal(fresh.body.calls.cost, 1);
      assert.equal((await ask(who, question, now)).body.days[0].status, 'closed');
    });
  });

  it('that the host can’t give are never the old ones told as new', async () => {
    const at = ms('2027-02-06T13:00:00Z');
    const who = await world.asker(at);
    assert.equal((await ask(who, 'closings?state=mi', at)).status, 200);
    world.host.odd.set(CLOSINGS, 503);
    const r = await ask(who, 'closings?state=mi&fresh=now', at);
    assert.deepEqual([r.status, r.body.error], [503, 'try_again']);
    // Without it, the copy of this minute is what an ordinary question gets.
    assert.equal((await ask(who, 'closings?state=mi', at)).status, 200);
    world.host.odd.clear();
  });

  it('of over three hours ago are not told, and of 15 minutes ago are late', async () => {
    const at = ms('2027-02-06T14:00:00Z');
    const who = await world.asker(at);
    const read = (seconds: number) =>
      closings(new Date(at - seconds * 1000).toISOString().replace('.000', ''), {});
    for (const [seconds, status, late] of [
      [900, 200, false],
      [901, 200, true],
      [3 * 3600, 200, true],
      [3 * 3600 + 1, 503, undefined],
    ] as const) {
      const r = await with_(read(seconds), () => ask(who, 'closings?state=mi&fresh=now', at));
      assert.deepEqual([r.status, r.body.late], [status, late], `${seconds}`);
      if (status === 503)
        assert.deepEqual([r.body.error, r.body.retry_after], ['no_fresh_data', 600]);
    }
  });

  it('are as large as fits: a state up to 81,920 bytes, a school up to 196,608', async () => {
    const at = ms('2027-02-06T15:00:00Z');
    const text = JSON.stringify(closings(quiet.generated(at), {}));
    const sized = (bytes: number) => text + ' '.repeat(bytes - text.length);
    let now = at;
    const who = await world.asker(at);
    for (const [bytes, question, status] of [
      [81_920, 'state=mi', 200],
      [81_921, 'state=mi', 503],
      [81_921, `school=${PINE[0]}`, 200],
      [196_608, 'district=2699990', 200],
      [196_609, 'district=2699990', 503],
      [196_609, 'state=mi', 503],
      [400_000, `school=${PINE[0]}`, 503],
    ] as const) {
      const r = await with_(sized(bytes), () =>
        ask(who, `closings?${question}&fresh=now`, (now += MINUTE)),
      );
      assert.equal(r.status, status, `${bytes} ${question}`);
      if (status === 200) continue;
      assert.equal(r.body.error, 'too_many_today');
      const smaller = bytes <= 196_608;
      assert.equal(/Ask by district or by school\.$/.test(r.body.message), smaller);
      assert.equal(/The map shows them/.test(r.body.message), !smaller);
    }
  });

  it('that do not read are not answered from', async () => {
    const at = ms('2027-02-06T16:00:00Z');
    const good = closings(quiet.generated(at), {
      '2027-02-06': [{ id: PINE[0]!, status: 1, shift: 60 }],
    });
    const day = good.days[0]!;
    let now = at;
    const who = await world.asker(at);
    for (const [name, file] of Object.entries({
      'no JSON': '{"schema_version":1,',
      'a page of a network’s own': '<!doctype html>',
      'another format': { ...good, schema_version: 2 },
      'no days': { ...good, days: undefined },
      'no directory': { ...good, directory: null },
      'no time': { ...good, generated_at: 'today' },
      'a short column': { ...good, days: [{ ...day, statuses: [] }] },
      'no column': { ...good, days: [{ ...day, reasons: undefined }] },
      'clocks that miss': { ...good, days: [{ ...day, clocks: [] }] },
      'an unknown status': { ...good, days: [{ ...day, statuses: [9] }] },
    })) {
      const text = typeof file === 'string' ? file : JSON.stringify(file);
      const r = await with_(text, () =>
        ask(who, `closings?school=${PINE[0]}&fresh=now`, (now += MINUTE)),
      );
      assert.deepEqual([r.status, r.body.error, r.rows[1]], [503, 'try_again', 0], name);
    }
    const r = await with_(good, () =>
      ask(who, `closings?school=${PINE[0]}&fresh=now`, now + MINUTE),
    );
    assert.deepEqual([r.status, r.body.days[0].minutes], [200, 60]);
  });
});

describe('the names', () => {
  it('are read once, and again when the site was put up anew', async () => {
    const at = ms('2027-02-07T12:00:00Z');
    const who = await world.asker(at);
    const files = async (question: string, now = at) => {
      world.host.look();
      const r = await ask(who, question, now);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      return world.host.look().filter((url) => url !== CLOSINGS);
    };
    const school = `closings?school=${PINE[0]}`;
    await files(school);
    assert.deepEqual(await files(school), []);
    assert.deepEqual(await files('closings?district=2699990', at + 5 * MINUTE), [SITE_LIST]);
    // Another build: the old addresses are gone, and the copy of the list is a minute old.
    const other = { ...NAMES, 'schools/meta.json': 'schools/meta.00000000aa.json' };
    world.host.rebuild(other);
    try {
      const now = at + 6 * MINUTE;
      assert.deepEqual(await files('closings?state=ca', now), [
        stateAddress('ca'),
        SITE_LIST,
        stateAddress('ca', other),
      ]);
      assert.deepEqual(await files('closings?district=2199990', now), [
        districtAddress('2199990', other),
      ]);
    } finally {
      world.host.rebuild(NAMES);
    }
    // The list is five minutes old: read again, and the file it now names.
    const third = { ...NAMES, 'schools/points.bin': 'schools/points.00000000ab.bin' };
    world.host.rebuild(third);
    try {
      assert.deepEqual(await files('closings?school=Z9999903', at + 20 * MINUTE), [
        SITE_LIST,
        schoolAddress('Z9999903', third),
      ]);
    } finally {
      world.host.rebuild(NAMES);
    }
  });

  it('are never used with the closings of another directory', async () => {
    const at = ms('2027-02-07T13:00:00Z');
    const who = await world.asker(at);
    const newer = { ...STAMP, generated_on: '2027-02-01' };
    const read = new Date(at - 60_000).toISOString().replace('.000', '');
    const day = { '2027-02-07': [{ id: PINE[0]!, status: 0 as const }] };
    await ask(who, 'closings?district=2699990', at);
    // The closings are of the new one, the site is not yet: one more look, then no answer.
    world.host.look();
    const r = await with_(closings(read, day, newer), () =>
      ask(who, 'closings?district=2699990&fresh=now', at),
    );
    assert.deepEqual([r.status, r.body.error, r.body.retry_after], [503, 'updating', 600]);
    assert.deepEqual(world.host.look(), [CLOSINGS, SITE_LIST, CLOSINGS]);
    // The site has it too by now: found out in the same call.
    const other = { ...NAMES, 'schools/meta.json': 'schools/meta.00000000bb.json' };
    world.host.rebuild(other, newer);
    try {
      const now = at + 11 * MINUTE;
      const again = await with_(closings(read, day, newer), () =>
        ask(who, 'closings?district=2699990&fresh=now', now),
      );
      assert.equal(again.status, 200, JSON.stringify(again.body));
      assert.equal(again.body.days[0].counts.closed, 1);
    } finally {
      world.host.rebuild(NAMES);
    }
  });

  it('that do not come, or do not read, are no answer', async () => {
    const at = ms('2027-02-08T12:00:00Z');
    const who = await world.asker(at);
    let now = at;
    let build = 0;
    for (const [address, question, answer] of [
      [() => SITE_LIST, 'state=wi', 500],
      [() => SITE_LIST, 'state=wi', '{}'],
      [() => SITE_LIST, 'state=wi', '{"files":{}}'],
      [(names: typeof NAMES) => stateAddress('wi', names), 'state=wi', 500],
      [(names: typeof NAMES) => stateAddress('wi', names), 'state=wi', 404],
      [(names: typeof NAMES) => stateAddress('wi', names), 'state=wi', '{"v":2}'],
      [(names: typeof NAMES) => districtAddress('5999990', names), 'district=5999990', 'not gzip'],
      [(names: typeof NAMES) => schoolAddress('219999000002', names), 'school=219999000002', 503],
    ] as const) {
      // A build of its own for each, so that no file of it was read before.
      const names = { ...NAMES, 'schools/points.bin': `schools/points.${(build += 1)}.bin` };
      world.host.rebuild(names);
      const where = address(names);
      world.host.odd.set(where, answer);
      const r = await ask(who, `closings?${question}`, (now += 11 * MINUTE));
      assert.deepEqual([r.status, r.body.error, r.rows[1]], [503, 'try_again', 0], where);
      world.host.odd.clear();
      assert.equal((await ask(who, `closings?${question}`, (now += 11 * MINUTE))).status, 200);
    }
    world.host.rebuild(NAMES);
  });
});

describe('a host that hangs', () => {
  it('is waited for four seconds, then nothing is counted', async () => {
    const at = ms('2027-02-09T12:00:00Z');
    const who = await world.asker(at);
    world.host.odd.set(CLOSINGS, 'hang');
    const from = performance.now();
    const r = await ask(who, 'closings?state=mi&fresh=now', at);
    const took = performance.now() - from;
    world.host.odd.clear();
    assert.deepEqual([r.status, r.body.error, r.rows[1]], [503, 'try_again', 0]);
    assert.ok(took > 3_500 && took < 9_000, `${took} ms`);
  });
});

// --- The brakes ------------------------------------------------------------------------------------

describe('refused again and again', () => {
  it('waits longer each time, and asks no database', async () => {
    const at = ms('2027-02-10T12:00:00Z');
    const who = await world.asker(at);
    await api.sql(
      "UPDATE open_accounts SET used = 100, month = '2027-02' WHERE user_id = ?",
      who.userId,
    );
    const waits: number[] = [];
    let now = at;
    for (let n = 0; n < 9; n++) {
      const r = await ask(who, 'closings?state=mi', now);
      assert.equal(r.body.error, 'month_used_up');
      // Asked again of the database once a minute.
      assert.equal(r.rows[0]! > 0, n === 0, `refusal ${n + 1}: ${r.rows[0]} rows read`);
      waits.push(r.waited / 1000);
      now += 1_000;
    }
    assert.deepEqual(waits, [0, 0, 0, 2, 4, 8, 16, 20, 20]);
    assert.ok((await ask(who, 'closings?state=mi', at + MINUTE)).rows[0]! > 0);
    // Ten quiet minutes and it starts over; another account never waited.
    assert.equal((await ask(who, 'closings?state=mi', at + 11 * MINUTE)).waited, 0);
    const other = await world.asker(at);
    assert.equal((await ask(other, 'closings?bad=1', now)).waited, 0);
  });

  it('is counted by the network where there is no key of ours', async () => {
    const at = ms('2027-02-10T13:00:00Z');
    const from = async (ip: string, key: string | null) =>
      (await world.ask('closings?state=mi', { key, at, ip })).waited / 1000;
    const waits = [];
    for (const [ip, key] of [
      ['203.0.113.5', null],
      ['203.0.113.6', 'nonsense'],
      ['203.0.113.7', `snow_${'2'.repeat(32)}`],
      ['203.0.113.5', null],
    ] as const)
      waits.push(await from(ip, key));
    assert.deepEqual(waits, [0, 0, 0, 2]);
    assert.equal(await from('203.0.114.5', null), 0);
    const six = ['2001:db8:1:2::1', '2001:db8:1:2:ffff::9', '2001:db8:1:2::3', '2001:db8:1:2::4'];
    const others = [];
    for (const ip of six) others.push(await from(ip, null));
    assert.deepEqual(others, [0, 0, 0, 2]);
    // Somebody with a key on that network does not wait for them.
    const who = await world.asker(at);
    const r = await world.ask('closings?state=ak', { key: who.key, at, ip: '203.0.113.5' });
    assert.equal(r.waited, 0);
  });

  it('does not touch an answer that was given, or a 404 that was paid for', async () => {
    const at = ms('2027-02-10T14:00:00Z');
    const who = await world.asker(at);
    for (let n = 0; n < 6; n++) {
      const r = await ask(who, 'closings?school=269999000999', at);
      assert.deepEqual([r.status, r.waited], [404, 0]);
    }
  });

  it('ends when what it was refused for ends', async () => {
    const at = ms('2027-02-10T15:00:50Z');
    const who = await world.asker(at);
    for (let n = 0; n < 10; n++) await ask(who, 'closings?state=mi', at);
    const r = await ask(who, 'closings?state=mi', at);
    assert.deepEqual([r.body.error, r.body.retry_after], ['too_fast', 10]);
    // Kept for the ten seconds that are left of the minute, not for a whole one.
    assert.equal((await ask(who, 'closings?state=mi', at + 10_000)).status, 200);
  });

  it('comes to usage too, which no database counts: ten a minute for a key', async () => {
    const at = ms('2027-02-10T16:00:10Z');
    const who = await world.asker(at);
    for (let n = 0; n < 10; n++) {
      const r = await ask(who, 'usage', at + n);
      assert.deepEqual([r.status, r.waited], [200, 0]);
    }
    const waits: number[] = [];
    for (let n = 0; n < 6; n++) {
      const r = await ask(who, 'usage', at + 100 + n);
      const waited = r.waited / 1000;
      // The minute's end is told from when the answer goes out.
      assert.deepEqual(
        [r.status, r.body.error, r.body.retry_after],
        [429, 'too_fast', 50 - waited],
      );
      assert.equal(r.rows[0]! > 0, n === 0, `refusal ${n + 1}: ${r.rows[0]} rows read`);
      waits.push(waited);
    }
    assert.deepEqual(waits, [0, 0, 0, 2, 4, 8]);
    // It takes no call away, another key asks on, and the next minute starts anew.
    assert.equal((await ask(who, 'closings?state=mi', at + 200)).status, 200);
    const other = await world.asker(at);
    assert.equal((await ask(other, 'usage', at + 200)).status, 200);
    const next = await ask(who, 'usage', at + 50_000);
    assert.deepEqual([next.status, next.body.calls.used], [200, 1]);
  });

  it('is remembered for a thousand callers at the most', async () => {
    const slow = await moduleOf<typeof import('../src/open/slow.ts')>('open/slow.ts');
    for (let n = 0; n < 4; n++) slow.waitFor('first', 1_000);
    for (let n = 0; n < 999; n++) assert.equal(slow.waitFor(`caller ${n}`, 1_000), 0);
    assert.equal(slow.waitFor('first', 1_000), 4_000);
    // One more and the list is empty again.
    assert.equal(slow.waitFor('one more', 1_000), 0);
    assert.equal(slow.waitFor('first', 1_000), 0);
    assert.equal(slow.waitFor('one more', 1_000), 0);
  });

  it('really waits, with the Worker’s own clock', async () => {
    const real = await startWorld({}, false);
    try {
      const took: number[] = [];
      for (let n = 0; n < 4; n++) {
        const from = performance.now();
        const r = await real.api.call('GET', '/open/v1/usage', { origin: null });
        took.push(performance.now() - from);
        assert.deepEqual([r.status, r.body.error], [401, 'no_key']);
      }
      assert.ok(
        took.slice(0, 3).every((time) => time < 1_500),
        took.join(', '),
      );
      assert.ok(took[3]! > 1_900 && took[3]! < 5_000, took.join(', '));
    } finally {
      await real.api.close();
    }
  });
});

// --- Who may ask ------------------------------------------------------------------------------------

describe('a page of any site', () => {
  it('can ask, and read the answer', async () => {
    const at = '2027-02-11T12:00:00Z';
    const who = await world.asker(at);
    for (const origin of ['https://board.example', ORIGIN, null])
      for (const [question, key] of [
        ['closings?state=mi', who.key],
        ['usage', who.key],
        ['usage', null],
        ['nothing', null],
      ] as const) {
        const r = await world.ask(question, { key, at, origin });
        assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
        assert.equal(r.headers.get('Access-Control-Expose-Headers'), 'Retry-After');
        assert.equal(r.headers.get('Access-Control-Allow-Credentials'), null);
        assert.equal(r.headers.get('Cache-Control'), 'no-store');
        assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
        assert.equal(r.headers.get('Content-Type'), 'application/json; charset=utf-8');
      }
  });

  it('is told so before it asks, and not for the keys', async () => {
    const ask = (path: string, origin: string) =>
      api.call('OPTIONS', path, { origin, headers: { 'X-Test-Now': String(ms(AT)) } });
    for (const path of ['closings?state=mi', 'find', 'usage', 'chance', 'nothing']) {
      const r = await ask(`/open/v1/${path}`, 'https://board.example');
      assert.equal(r.status, 204);
      assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
      assert.equal(r.headers.get('Access-Control-Allow-Methods'), 'GET, OPTIONS');
      assert.equal(r.headers.get('Access-Control-Allow-Headers'), 'Authorization');
      assert.equal(r.headers.get('Access-Control-Max-Age'), '86400');
    }
    for (const path of ['keys', 'keys/1', 'admin/use']) {
      const other = await ask(`/open/v1/${path}`, 'https://board.example');
      assert.equal(other.headers.get('Access-Control-Allow-Origin'), null);
      const own = await ask(`/open/v1/${path}`, ORIGIN);
      assert.equal(own.headers.get('Access-Control-Allow-Origin'), ORIGIN);
    }
  });
});

describe('what was asked', () => {
  it('is in no log and no table', async () => {
    const at = ms('2027-02-12T12:00:00Z');
    const who = await world.asker(at);
    await ask(who, 'closings?school=Z9999902', at);
    await ask(who, 'find?name=montessori&state=mi', at);
    const tables = await api.sql("SELECT name FROM sqlite_master WHERE type = 'table'");
    for (const { name } of tables) {
      if (String(name).startsWith('_')) continue;
      const text = JSON.stringify(await api.sql(`SELECT * FROM "${name}"`));
      assert.doesNotMatch(text, /Z9999902|montessori|snow_/i, name);
    }
    const folder = new URL('../src/open/', import.meta.url);
    const lines = readdirSync(folder).flatMap(
      (file) => readFileSync(new URL(file, folder), 'utf8').match(/console\.[^;]*;/g) ?? [],
    );
    assert.deepEqual(lines.length, 1);
    assert.match(lines[0]!, /^console\.error\('open api', error instanceof Unreadable \?/);
    const { origin } = new URL(CLOSINGS);
    for (const url of everAsked)
      assert.ok(
        url === CLOSINGS || url.startsWith(PARTS) || url.startsWith('https://snowlightmap.com/'),
        `asked of ${url}, not of ${origin} or our own site`,
      );
    assert.ok(everAsked.size > 10);
  });
});

describe('the Worker', () => {
  it('is deployed anew when a file of the site’s that it is made with changes', async () => {
    const root = new URL('../../', import.meta.url);
    const { metafile } = await build({
      entryPoints: [new URL('api/src/index.ts', root).pathname],
      absWorkingDir: root.pathname,
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      metafile: true,
      write: false,
    });
    const { inputs } = Object.values(metafile.outputs)[0]!;
    const used = Object.keys(inputs).filter((file) => file.startsWith('web/'));
    assert.ok(used.length > 5);
    const workflow = readFileSync(new URL('.github/workflows/api.yml', root), 'utf8');
    for (const file of used) assert.ok(workflow.includes(`      - ${file}\n`), file);
  });
});

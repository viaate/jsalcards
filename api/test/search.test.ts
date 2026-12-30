import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import {
  CLOSINGS,
  NAMES,
  PARTS,
  STAMP,
  closings,
  forecast,
  moduleOf,
  ms,
  partAddress,
  startWorld,
  wordAddress,
  type World,
} from './open-world.ts';

/** A winter Tuesday, 7:02 AM in Michigan, and the reading and the forecast of just before. */
const AT = '2027-01-12T12:02:00Z';
const READ = '2027-01-12T12:00:41Z';
const MADE = '2027-01-12T11:40:00Z';
const DAYS = ['2027-01-12', '2027-01-13'];
const MICHIGAN = 'America/Detroit';
const HIGH = '269999000003';

let world: World;
before(async () => {
  world = await startWorld();
});
after(() => world.api.close());

async function search(question: string, at = AT) {
  world.host.now = ms(at);
  return world.api.call('GET', `/v1/search?${question}`, {
    origin: null,
    headers: { 'X-Test-Now': String(ms(at)) },
  });
}
/** Asks with these files on the hosts, in a minute of its own: nothing kept is young enough. */
let minute = 0;
async function told(
  question: string,
  rows: Parameters<typeof closings>[1] = {},
  chances: Parameters<typeof forecast>[2] = {},
  days = DAYS,
  [at, read, made]: readonly [string, string, string] = [AT, READ, MADE],
) {
  const after = minute++ * 120_000;
  const later = (time: string): string =>
    new Date(ms(time) + after).toISOString().replace('.000', '');
  world.host.closings = closings(later(read), rows);
  world.host.forecast = forecast(later(made), days, chances);
  const r = await search(question, later(at));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
}
const PINE = {
  '2699990': {
    zone: MICHIGAN,
    days: [
      [0.43, 0.2],
      [0.02, 0.1],
    ] as never,
  },
};

describe('the old fields', () => {
  it('keys names and ids as the site does', async () => {
    const { idKey, plainName } = await moduleOf<typeof import('../src/search.ts')>('search.ts');
    assert.equal(plainName('The Pine Lakes School'), 'thepinelakesschool');
    assert.equal(idKey('062271003088'), '0622710');
    assert.equal(idKey('A1234567'), 'A1234');
  });

  it('stay as they were: each school with its page and the lines of its id file', async () => {
    const body = await told('q=pine+hollow+high&state=MI');
    assert.deepEqual(body.results[0], {
      name: 'Pine Hollow High School',
      city: 'Pine Hollow',
      grades: '9\u201312',
      kind: 'Public',
      url: 'https://snowlightmap.com/schools/mi/pine-hollow-high-school-269999000003/',
      id: HIGH,
      status: 'Status line of Pine Hollow High School',
      chance: 'Chance line of Pine Hollow High School',
    });
    assert.equal(body.query, 'pine hollow high');
    assert.equal(body.state, 'mi');
    assert.match(body.note, /Updated time/);
  });

  it('still have the schools whose names start with half a name', async () => {
    const body = await told('q=Creeksi&state=mi');
    assert.equal(body.results.length, 8);
    assert.equal(body.match, 'none');
    assert.equal((await told('q=Creekside+B+Elem&state=mi')).results.length, 8);
    // Before those that have only its other words: no name has "Midd".
    const { match, results } = await told('q=Two+Rivers+Midd&state=mi');
    assert.deepEqual([match, results[0].name], ['close', 'Two Rivers Middle']);
    assert.ok(results.length > 1);
  });
});

describe('the finder', () => {
  it('takes a name as people say it, with or without its state', async () => {
    for (const said of [
      'q=Pine+Hollow+High+School&state=mi',
      'q=pine+hollow+hs',
      'q=the+PINE+HOLLOW+SR+HIGH+pine+hollow,+mi',
      'q=Pine+Hollow+High+School+Michigan',
      'q=Is+Pine+Hollow+High+School+closed+today%3F&state=Michigan',
      'q=snow+day+chance+for+pine+hollow+high+school',
      'q=Pine+Hollow+High+School,+Pine+Hollow,+MI+49999',
    ]) {
      const body = await told(said);
      assert.equal(body.match, 'one', said);
      assert.deepEqual([body.matches[0].id, body.matches.length], [HIGH, 1], said);
    }
    const saint = await told('q=St.+Somewhere+Academy&state=mi');
    assert.equal(saint.matches[0].id, 'Z9999901');
  });

  it('knows a district', async () => {
    const { match, matches } = await told('q=pine+hollow+area+school+district');
    assert.equal(match, 'one');
    const { status: _, chance: __, answer: ___, ...district } = matches[0];
    assert.deepEqual(district, {
      kind: 'district',
      name: 'Pine Hollow Area Schools',
      city: null,
      state: 'MI',
      grades: null,
      id: '2699990',
      url: 'https://snowlightmap.com/districts/mi/pine-hollow-area-schools-2699990/',
    });
  });

  it('picks none of several that fit alike, and says so with their towns', async () => {
    const four = await told('q=Bellmoor+Academy');
    assert.equal(four.match, 'several');
    assert.equal(four.match_count, four.matches.length);
    assert.match(
      four.answer,
      /^4 fit "Bellmoor Academy" equally well\. Which one do you mean\? Bellmoor Academy - North Campus in Quenby, MI; /,
    );
    // A town of two states, before the schools there that are called so.
    const two = await told('q=Two+Rivers');
    assert.equal(two.match, 'several');
    assert.match(
      two.answer,
      /^More than one town or district is called Two Rivers: in Michigan and Wisconsin\. Which /,
    );
    const pair = await told('q=pine+hollow+schools');
    assert.equal(pair.match, 'one');
  });

  it('gives both of two schools of one name, though one is listed by its campus', async () => {
    const asked = 'q=what+is+the+chance+of+school+closing+tomorrow+at+oak+glen+school';
    const both = await told(asked);
    assert.deepEqual([both.match, both.match_count], ['several', 2]);
    assert.match(
      both.answer,
      /^2 fit "oak glen school" equally well\. Which one do you mean\? Oak /,
    );
    assert.match(both.answer, /Oak Glen School in Sunny Valley, CA has no closing/);
    assert.match(both.answer, /The Oak Glen School - Quenby Campus in Quenby, MI has no closing/);
    const { match, matches } = await told(`${asked}+quenby+mi`);
    assert.deepEqual([match, matches[0].id], ['one', 'Z9999905']);
  });

  it('asks for the campus where the town tells nothing', async () => {
    const { match_count: count, answer } = await told('q=is+bellmoor+academy+quenby+mi+closed');
    assert.equal(count, 4);
    assert.match(answer, /^4 fit .* Bellmoor Academy - South Campus in Quenby, MI; /);
    assert.match(answer, /\. Ask again with its full name\.$/);
  });

  it('asks which school is meant where the question names none', async () => {
    for (const said of ['q=is+school+closed+tomorrow%3F', 'q=chance+of+a+snow+day&state=mi']) {
      const body = await told(said);
      assert.deepEqual([body.match, body.matches], ['none', []], said);
      assert.equal(
        body.answer,
        'Which school or district do you mean? Ask again with its name, city and state.',
      );
    }
  });

  it('says back the name alone, and not the question', async () => {
    const { answer } = await told('q=is+nowhere+middle+closed+tomorrow%3F');
    assert.match(answer, /^Snowlight found no school or district called "nowhere middle", so /);
    const slip = await told('q=will+pine+holow+high+school+be+closed+tomorrow');
    assert.match(slip.answer, /^No school or district is called just "pine holow high school"\. /);
  });

  it('takes a district’s whole name for the district, not for its schools', async () => {
    const { match, matches } = await told('q=Two+Zones+County');
    assert.deepEqual([match, matches[0].id], ['one', '2199990']);
  });

  it('reads no part of a text that is too long: its town could be the part left out', async () => {
    const long = `${'pine '.repeat(25)}hollow high school`;
    const { match, answer } = await told(`q=${encodeURIComponent(long)}`);
    assert.equal(match, 'none');
    // There may be one: it was not looked up.
    assert.equal(
      answer,
      "That is too much to look up at once, so Snowlight can't say. Ask again with just the school's name, city and state.",
    );
    const cut = await told(`q=${encodeURIComponent(`${'x'.repeat(119)}\u{1f600}`)}`);
    assert.equal(cut.query, 'x'.repeat(119));
  });

  it('has a word that every object has too', async () => {
    assert.equal((await told('q=constructor+high+school')).match, 'none');
  });

  it('says when nothing has just that name', async () => {
    const slip = await told('q=Pine+Holow+High+School&state=mi');
    assert.deepEqual([slip.match, slip.matches[0].id], ['close', HIGH]);
    assert.match(
      slip.answer,
      /^No school or district is called just "Pine Holow High School"\. The closest is: Pine Hollow High School in Pine Hollow, MI /,
    );
  });

  it('names the nearest where a word is no name’s, and is not sure where that can be a place', async () => {
    const slang = await told('q=is+pine+hollow+high+school+closed+tomorrow+lmai');
    assert.deepEqual([slang.match, slang.matches[0].id], ['close', HIGH]);
    assert.match(
      slang.answer,
      /^No school or district is called just "pine hollow high school, lmai"\. The closest is: Pine Hollow High School in Pine Hollow, MI has no closing/,
    );
    const place = await told('q=is+pine+hollow+high+school+zorptown+closed+tomorrow');
    assert.deepEqual([place.match, place.matches[0].id], ['close', HIGH]);
    assert.match(
      place.answer,
      /^No school or district is called just "pine hollow high school zorptown"\. Snowlight doesn't know "zorptown", so this may not be the one you mean\. The closest is: Pine Hollow High School in Pine Hollow, MI /,
    );
    const both = await told('q=creekside+zorp+lmai');
    assert.match(both.answer, / Snowlight doesn't know "zorp" or "lmai", so .* 9 are close: /);
  });

  it('gives no school for a name that is none, never another level or town', async () => {
    for (const said of [
      'q=zzzz+high&state=mi',
      'q=Pine+Lakes+High+School&state=mi',
      'q=Pine+Hollow+High+School+Two+Rivers&state=mi',
      'q=Pine+Hollow+High+School&state=ca',
    ]) {
      const body = await told(said);
      assert.deepEqual([body.match, body.matches, body.match_count], ['none', [], 0], said);
      assert.match(body.answer, /found no school or district called/);
      assert.doesNotMatch(body.answer, /open|0%/);
    }
    assert.equal(
      (await told('q=juneau+high&state=ak')).answer,
      "Snowlight has no schools in Alaska yet, so it can't say.",
    );
  });
});

describe('the answer', () => {
  it('trusts no list of closings that is over 90 minutes old', async () => {
    const rows = { '2027-01-12': [{ id: HIGH, status: 0 as const }] };
    const at = (read: string) => told('q=pine+hollow+high', rows, PINE, DAYS, [AT, read, MADE]);
    assert.equal((await at('2027-01-12T10:33:00Z')).matches[0].status.code, 'closed');
    const { status, chance, answer } = (await at('2027-01-12T10:31:00Z')).matches[0];
    assert.deepEqual(
      [status.code, status.updated_at, status.updated_text, status.other_days],
      ['no_report', null, null, []],
    );
    assert.deepEqual([chance.available, chance.reason], [false, 'not_read']);
    assert.match(
      answer,
      /MI could not be checked for closings right now \(as of \d:\d\d AM Eastern time on Tue, Jan 12\)\. The snow day chance can't be given right now\.$/,
    );
  });

  it('has the chance in numbers, and one sentence of it all', async () => {
    const body = await told('q=pine+hollow+high&state=mi', {}, PINE);
    const [{ status, chance, answer }] = body.matches;
    const stamp = /^2027-01-12T\d\d:\d\d:41-05:00$/;
    assert.deepEqual([chance.percent, chance.for_date], [2, '2027-01-13']);
    assert.match(chance.updated_at, /^2027-01-12T\d\d:\d\d:00-05:00$/);
    assert.match(status.updated_at, stamp);
    assert.match(status.updated_text, /^\d:\d\d AM Eastern time on Tue, Jan 12$/);
    assert.deepEqual(
      { ...status, updated_at: null, updated_text: null },
      {
        code: 'none_posted',
        for_date: '2027-01-12',
        updated_at: null,
        updated_text: null,
        posted_at: null,
        reason: null,
        delay_minutes: null,
        time: null,
        other_days: [
          {
            code: 'none_posted',
            for_date: '2027-01-13',
            text: 'No closing or delay posted so far for Wed, Jan 13',
          },
        ],
        text: 'No closing or delay posted so far for Tue, Jan 12',
      },
    );
    assert.equal(body.answer, answer);
    assert.doesNotMatch(answer, /\bopen\b/);
  });

  it('has the chance of today before its day begins', async () => {
    const early = ['2027-01-12T10:00:00Z', '2027-01-12T09:58:41Z', '2027-01-12T09:40:00Z'] as const;
    minute = 0;
    const { matches } = await told('q=pine+hollow+high&state=mi', {}, PINE, DAYS, early);
    assert.deepEqual(matches[0].chance, {
      available: true,
      percent: 43,
      for_date: '2027-01-12',
      updated_at: '2027-01-12T04:40:00-05:00',
      reason: null,
      next_available_date: null,
      next_for_date: null,
      text: 'Snow day chance for Tue, Jan 12: 43%, and for Wed, Jan 13: 2%',
    });
    assert.equal(
      matches[0].answer,
      'Pine Hollow High School in Pine Hollow, MI has no closing or delay posted so far for ' +
        'Tue, Jan 12 or Wed, Jan 13 (as of 4:58 AM Eastern time on Tue, Jan 12). ' +
        'Snow day chance for Tue, Jan 12: 43%, and for Wed, Jan 13: 2%.',
    );
    // The forecast of tomorrow is not always there yet.
    const today = { '2699990': { zone: MICHIGAN, days: [[0.43, 0.2], null] as never } };
    const alone = (await told('q=pine+hollow+high&state=mi', {}, today, DAYS, early)).matches[0];
    assert.equal(alone.chance.text, 'Snow day chance for Tue, Jan 12: 43%');
  });

  it('names the clock it tells the time by', async () => {
    const central = {
      '2199990': {
        zone: 'America/Chicago',
        days: [
          [0.43, 0.2],
          [0.02, 0.1],
        ] as never,
      },
    };
    const said = async (chances: Parameters<typeof forecast>[2]): Promise<string> =>
      (await told('q=two+zones+high&state=ky', {}, chances)).matches[0].status.updated_text;
    minute = 0;
    assert.equal(await said(central), '6:00 AM Central time on Tue, Jan 12');
    // Its own zone is in the forecast. Without that it is its state's, an hour off its own clock.
    assert.equal(await said({}), '7:02 AM Eastern time on Tue, Jan 12');
  });

  it('says first what is posted, whatever day that is, then the day with nothing', async () => {
    const closed = { '2027-01-13': [{ id: HIGH, status: 0 as const }] };
    const noon = ['2027-01-12T17:02:00Z', '2027-01-12T17:00:41Z', '2027-01-12T16:40:00Z'] as const;
    const tomorrow = (await told('q=pine+hollow+high&state=mi', closed, PINE, DAYS, noon))
      .matches[0];
    // The map's day is still today.
    assert.deepEqual(
      [tomorrow.status.code, tomorrow.status.for_date, tomorrow.status.other_days[0].code],
      ['none_posted', '2027-01-12', 'closed'],
    );
    assert.match(
      tomorrow.answer,
      /, MI is closed on Wed, Jan 13 \(as of [^)]+\)\. No closing or delay posted so far for Tue, Jan 12\. The snow day chance is not given now, as a closing or other change is posted\. /,
    );
    const evening = [
      '2027-01-12T22:00:00Z',
      '2027-01-12T21:58:41Z',
      '2027-01-12T21:40:00Z',
    ] as const;
    const over = { '2027-01-12': [{ id: HIGH, status: 0 as const }] };
    const today = (await told('q=pine+hollow+high&state=mi', over, PINE, DAYS, evening)).matches[0];
    assert.match(
      today.answer,
      /, MI is closed on Tue, Jan 12 \(as of [^)]+\)\. No closing or delay posted so far for Wed, Jan 13\. Snow day chance for Wed, Jan 13: 2%\.$/,
    );
  });

  it('says nothing of a day that the reading could not know', async () => {
    // Read before midnight, asked after it: that reading had no Wednesday.
    const night = ['2027-01-12T05:02:00Z', '2027-01-12T04:58:41Z', '2027-01-12T04:40:00Z'] as const;
    minute = 0;
    const { status, answer } = (await told('q=pine+hollow+high&state=mi', {}, PINE, DAYS, night))
      .matches[0];
    assert.deepEqual([status.for_date, status.other_days], ['2027-01-12', []]);
    assert.doesNotMatch(answer.split('Snow day chance')[0], /Jan 13/);
  });

  it('tells when an early dismissal is', async () => {
    const early = [{ id: HIGH, status: 3 as const, clock: 690 }];
    const { status, answer } = (await told('q=pine+hollow+high&state=mi', { '2027-01-12': early }))
      .matches[0];
    assert.deepEqual([status.code, status.time], ['early_dismissal', '11:30']);
    assert.equal(status.text, 'Early dismissal at 11:30 AM for Tue, Jan 12');
    assert.match(answer, /, MI lets out early on Tue, Jan 12, at 11:30 AM \(as of/);
  });

  it('is never a chance of 0% or 100%', async () => {
    const evening = [
      '2027-01-12T22:00:00Z',
      '2027-01-12T21:58:41Z',
      '2027-01-12T21:40:00Z',
    ] as const;
    for (const [chance, percent, text] of [
      [0.01, 1, '1%'],
      [0.014, 1, '1%'],
      [0.99, 99, '99%'],
    ] as const) {
      const place = { '2699990': { zone: MICHIGAN, days: [null, [chance, 0]] as never } };
      const { matches } = await told('q=pine+hollow+high&state=mi', {}, place, DAYS, evening);
      assert.equal(matches[0].chance.percent, percent);
      assert.match(matches[0].answer, new RegExp(`Wed, Jan 13: ${text}\\.$`));
      // From 3:30 PM the day told of is the next one, as on the map.
      assert.equal(matches[0].status.for_date, '2027-01-13');
    }
  });

  it('tells a closing, a delay with its length, and what is posted for another day', async () => {
    const { matches } = await told(
      'q=pine+hollow+high&state=mi',
      {
        '2027-01-12': [{ id: HIGH, status: 1, reason: 0, announced: 90, shift: 120 }],
        '2027-01-13': [{ id: HIGH, status: 0, reason: 2, announced: 5 }],
      },
      PINE,
    );
    const { status, chance, answer } = matches[0];
    assert.equal(status.code, 'delayed');
    assert.equal(status.delay_minutes, 120);
    assert.equal(status.reason, 'winter_storm');
    assert.match(status.posted_at, /^2027-01-12T\d\d:\d\d:00-05:00$/);
    assert.deepEqual(status.other_days, [
      { code: 'closed', for_date: '2027-01-13', text: 'Closed for Wed, Jan 13' },
    ]);
    assert.equal(status.text, 'Delayed start by 120 minutes for Tue, Jan 12');
    assert.deepEqual(
      [chance.available, chance.percent, chance.reason, chance.next_available_date],
      [false, null, 'closing_posted', '2027-01-13'],
    );
    assert.equal(chance.next_for_date, '2027-01-14');
    assert.match(
      answer,
      /^Pine Hollow High School in Pine Hollow, MI has a delayed start on Tue, Jan 12, by 120 minutes \(as of .+\)\. Also posted: Closed for Wed, Jan 13\. The snow day chance is not given now, as a closing or other change is posted\. The next one is for Thu, Jan 14 and shows on Wed, Jan 13\.$/,
    );
  });

  it('says of a break when the next chance comes, also with a closing posted in it', async () => {
    const holiday = [
      '2026-12-29T16:00:00Z',
      '2026-12-29T15:58:41Z',
      '2026-12-29T15:40:00Z',
    ] as const;
    const off = { '2699990': { zone: MICHIGAN, days: [null, null] } };
    const days = ['2026-12-29', '2026-12-30'];
    const ask = async (rows: Parameters<typeof closings>[1]) =>
      (await told('q=pine+hollow+high&state=mi', rows, off, days, holiday)).matches[0];
    const quiet = await ask({});
    assert.deepEqual(
      [quiet.chance.reason, quiet.chance.next_available_date, quiet.chance.next_for_date],
      ['winter_break', '2027-01-03', '2027-01-04'],
    );
    const closed = await ask({ '2026-12-30': [{ id: HIGH, status: 0 }] });
    assert.deepEqual(
      [closed.chance.reason, closed.chance.next_available_date, closed.chance.next_for_date],
      ['closing_posted', '2027-01-03', '2027-01-04'],
    );
    assert.equal(closed.status.code, 'none_posted');
    assert.equal(closed.status.other_days[0].code, 'closed');
  });

  it('says of a weekend that it is one', async () => {
    const friday = [
      '2027-01-15T22:00:00Z',
      '2027-01-15T21:58:41Z',
      '2027-01-15T21:40:00Z',
    ] as const;
    const off = { '2699990': { zone: MICHIGAN, days: [[0.2, 0.1], null] as never } };
    const days = ['2027-01-15', '2027-01-16'];
    // Closed that Friday or not: it is the weekend why Saturday has none.
    for (const posted of [[], [{ id: HIGH, status: 0 as const }]]) {
      const rows = { '2027-01-15': posted };
      const { matches } = await told('q=pine+hollow+high&state=mi', rows, off, days, friday);
      assert.deepEqual(
        [matches[0].chance.reason, matches[0].chance.next_available_date],
        ['weekend', '2027-01-17'],
      );
      // Never "no chance", which is read as 0%.
      assert.match(
        matches[0].chance.text,
        /^The snow day chance is not given now, as the next day is not a school day\. The next one is for Mon, Jan 18 and shows on Sun, Jan 17$/,
      );
    }
  });

  it('never promises a next chance for a day that is there', async () => {
    // Closed today, and tomorrow's chance should be in the forecast by now and is not.
    const off = { '2699990': { zone: MICHIGAN, days: [[0.43, 0.2], null] as never } };
    const rows = { '2027-01-12': [{ id: HIGH, status: 0 as const }] };
    const { chance } = (await told('q=pine+hollow+high&state=mi', rows, off)).matches[0];
    assert.deepEqual([chance.available, chance.next_available_date], [false, null]);
    assert.doesNotMatch(chance.text, /shows on/);
  });

  it('says when most of a district is closed, and when only some of it is', async () => {
    const all = Array.from({ length: 12 }, (_, n) => ({
      id: `2699990${String(n + 1).padStart(5, '0')}`,
      status: 0 as const,
    }));
    const district = 'q=pine+hollow+area+schools';
    const off = { '2699990': { zone: MICHIGAN, days: [[0.43, 0.2], null] as never } };
    minute = 0;
    const most = (await told(district, { '2027-01-12': all.slice(0, 10) }, off)).matches[0];
    assert.equal(most.status.code, 'closed');
    // Ten of twelve are closed that day: a chance for it would speak against that.
    assert.equal(most.chance.available, false);
    // Two of its schools are not closed: the sentence never says that all of it is.
    assert.match(
      most.answer,
      /\(MI\) has 10 of 12 schools closed on Tue, Jan 12 \(as of [^)]+\)\. Nothing posted so far for the other 2\. /,
    );
    assert.equal(
      most.status.text,
      '10 of 12 schools closed for Tue, Jan 12. Nothing posted so far for the other 2',
    );
    // Tomorrow's is given where the forecast has it, as when all twelve are closed.
    for (const count of [10, 12]) {
      const { chance } = (await told(district, { '2027-01-12': all.slice(0, count) }, PINE))
        .matches[0];
      assert.deepEqual([chance.percent, chance.for_date], [2, '2027-01-13'], String(count));
    }
    const some = (await told(district, { '2027-01-12': all.slice(0, 3) }, off)).matches[0];
    assert.equal(some.status.code, 'some_schools');
    assert.deepEqual([some.chance.percent, some.chance.for_date], [43, '2027-01-12']);
    assert.match(some.answer, /has 3 of 12 schools closed on Tue/);
    const late = all.slice(3, 5).map((row) => ({ ...row, status: 1 as const, shift: 120 }));
    const both = (await told(district, { '2027-01-12': [...all.slice(0, 3), ...late] }, off))
      .matches[0];
    assert.match(
      both.answer,
      /has 3 of 12 schools closed and 2 of 12 with a delayed start on Tue, Jan 12 \([^)]+\)\. Nothing posted so far for the other 7\./,
    );
    const mixed = all.map((row, n) => (n < 6 ? row : { ...row, status: 2 as const }));
    const none = (await told(district, { '2027-01-12': mixed }, off)).matches[0];
    assert.match(none.answer, /has 6 of 12 schools closed and 6 of 12 with a remote day on/);
    assert.doesNotMatch(none.answer, /for the other/);
    const whole = (await told(district, { '2027-01-12': all }, off)).matches[0];
    assert.match(whole.answer, /\(MI\) is closed on Tue/);
  });
});

describe('what is not known', () => {
  const said = 'q=pine+hollow+high&state=mi';
  const later = (hours: number): string => new Date(ms(AT) + hours * 3_600_000).toISOString();

  it('is no_report and not_read, never "none posted"', async () => {
    world.host.forecast = forecast(MADE, DAYS, PINE);
    for (const [n, broken] of [
      502,
      'not json',
      closings('2027-01-12T01:00:00Z', {}),
      closings(READ, {}, { ...STAMP, generated_on: '2026-12-01' }),
      ' '.repeat(196_609),
    ].entries()) {
      world.host.closings = broken;
      const r = await search(
        said,
        new Date(ms('2027-01-12T12:30:00Z') + n * 120_000).toISOString(),
      );
      assert.equal(r.status, 200);
      const [{ status, chance, answer }] = r.body.matches;
      assert.deepEqual([status.code, status.updated_at], ['no_report', null], String(n));
      assert.deepEqual([chance.available, chance.reason], [false, 'not_read'], String(n));
      assert.match(answer, /could not be checked for closings/);
    }
  });

  it('keeps the closing when only the chance can’t be read', async () => {
    world.host.odd.set(partAddress('2699990'), 500);
    const { matches } = await told(said, { '2027-01-12': [{ id: HIGH, status: 0 }] }, PINE);
    world.host.odd.clear();
    assert.equal(matches[0].status.code, 'closed');
    assert.deepEqual([matches[0].chance.reason, matches[0].chance.percent], ['not_read', null]);
  });

  it('is not kept by anybody, and what is known is', async () => {
    // A day of its own each: nothing that was kept before is young enough.
    const kept = async (question: string, day: number): Promise<string | null> => {
      const at = (time: string): string => `2027-01-${day}T12:${time}Z`;
      world.host.forecast = forecast(at('00:00'), [`2027-01-${day}`, `2027-01-${day + 1}`], PINE);
      if (world.host.closings !== 500) world.host.closings = closings(at('01:00'), {});
      return (await search(question, at('02:00'))).headers.get('Cache-Control');
    };
    assert.equal(await kept(said, 18), 'public, max-age=60');
    // Of many of a name only the first ones' parts of the forecast are read, and that is no fault.
    assert.equal(await kept('q=creekside+elementary', 19), 'public, max-age=60');
    world.host.odd.set(partAddress('2699990'), 500);
    assert.equal(await kept(said, 20), 'no-store');
    world.host.odd.clear();
    world.host.closings = 500;
    assert.equal(await kept(said, 21), 'no-store');
  });

  it('is said at once when the files of words are out of reach, with the old fields', async () => {
    const at = later(30);
    world.host.odd.set(wordAddress('sunny'), 500);
    world.host.closings = null;
    const r = await search('q=sunny+valley+high&state=ca', at);
    assert.deepEqual([r.status, r.body.match, r.body.results.length], [200, 'none', 1]);
    assert.match(r.body.answer, /could not look/);
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    const bare = await search('q=sunny+valley+high', at);
    assert.deepEqual([bare.status, bare.body.error], [503, 'try_again']);
    world.host.odd.clear();
  });
});

describe('two questions at once', () => {
  it('keep the newer closings, though the one that waited hears that its own are unchanged', async () => {
    const source = await moduleOf<typeof import('../src/open/source')>('open/source.ts');
    const now = ms(AT);
    const read = (at: number) => source.closingsOf(new source.Reader(at), STAMP);
    const file = (at: string) =>
      Promise.resolve(Response.json(closings(at, {}), { headers: { ETag: at } }));
    let unchanged = (_: Response) => {};
    const slow = new Promise<Response>((resolve) => (unchanged = resolve));
    const answers = [file('2027-01-12T11:00:00Z'), slow, file('2027-01-12T11:05:00Z')];
    const real = globalThis.fetch;
    globalThis.fetch = () => answers.shift()!;
    try {
      await read(now);
      const waits = read(now + 240_000);
      await read(now + 240_100);
      unchanged(new Response(null, { status: 304 }));
      await waits;
      assert.equal((await read(now + 250_000)).generated_at, '2027-01-12T11:05:00Z');
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe('another build of the site', () => {
  it('is looked for when a school’s file is gone, though another one is still kept', async () => {
    await told('q=Sunny+Valley+High&state=ca');
    const names = Object.entries(NAMES).map(([name, file]) => [name, file.replace(/\.0/, '.9')]);
    world.host.rebuild(Object.fromEntries(names) as typeof NAMES);
    world.host.look();
    // The same minute: the site's list of files is still believed.
    const at = new Date(ms(AT) + (minute - 1) * 120_000 + 1_000).toISOString();
    const { body } = await search('q=Harbor+Light+Academy+Sunny+Valley&state=ca', at);
    assert.equal(body.match, 'one');
    // The first question after a deploy, where the site has no such files yet.
    for (const name of world.host.files.keys())
      if (name.includes('/schools/find/')) world.host.files.delete(name);
    world.host.look();
    await told('q=pinne+holow+quiett+lakke+uppper+rivvers+valeyy+suny&state=mi');
    assert.ok(world.host.look().length <= 50);
    world.host.rebuild(NAMES);
  });
});

describe('the door', () => {
  it('is open to any origin and keeps an answer for a minute', async () => {
    const at = (time: string): string => `2027-01-25T12:${time}Z`;
    world.host.closings = closings(at('01:00'), {});
    world.host.forecast = forecast(at('00:00'), ['2027-01-25', '2027-01-26'], PINE);
    const r = await search('q=pine+hollow+high&state=mi', at('02:00'));
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(r.headers.get('Cache-Control'), 'public, max-age=60');
  });

  it('answers a bad question with how to ask', async () => {
    const long = `q=pine&state=${'m'.repeat(41)}`;
    for (const bad of [
      long,
      'q=h&state=mi',
      'q=pine&state=zz',
      'state=mi',
      'q=pine&state=michigann',
    ]) {
      const r = await search(bad);
      assert.equal(r.status, 400, bad);
      assert.equal(r.body.error, 'bad_request');
      assert.match(r.body.usage, /state=<two-letter state/);
    }
  });

  it('asks our own hosts alone, for few files, and nothing of the database', async () => {
    world.host.look();
    await told('q=pine+hollow+high+pine+hollow&state=mi', {}, PINE);
    const asked = world.host.look();
    assert.ok(asked.length <= 9, String(asked.length));
    for (const url of asked)
      assert.ok(
        url === CLOSINGS || url.startsWith(PARTS) || url.startsWith('https://snowlightmap.com/'),
        url,
      );
    // The most a question can ask for, with every word of it mistyped: a request may have 50.
    await told('q=pinne+holow+quiett+lakke+uppper+rivvers+valeyy+suny+mesaa+harbr&state=mi');
    assert.ok(world.host.look().length <= 40);
    // Many words are not each looked for with a slip too.
    await told('q=aa1+bb2+cc3+dd4+ee5+ff6+gg7+hh8+ii9+jj1+kk2+ll3&state=mi');
    assert.ok(world.host.look().length <= 16);
  });
});

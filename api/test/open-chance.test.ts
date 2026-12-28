/**
 * The chance of no school in the API (docs/open-api.md, The chance; src/open/chance.ts): the site's
 * own number for the same day, and none wherever the site has none. The first part holds the
 * API's rules to the site's own code; the second asks the routes with the owner's key.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { build } from 'esbuild';
import type { Api } from './harness.ts';
import {
  CLOSINGS,
  PARTS,
  SCHOOLS,
  SITE_LIST,
  STAMP,
  closings,
  districtAddress,
  districtPosition,
  forecast,
  moduleOf,
  ms,
  partAddress,
  positionOf,
  schoolAddress,
  startWorld,
  type Asker,
  type Outlook,
  type Row,
  type World,
} from './open-world.ts';
import type * as Chance from '../src/open/chance.ts';
import type { ClosingsFile, PredictionsFile } from '../../web/src/types/generated';

const MINUTE = 60_000;
const DAY = 86_400_000;
const PINE = SCHOOLS.filter(({ district }) => district === '2699990').map(({ id }) => id);
const iso = (at: number): string => new Date(at).toISOString().replace(/\.\d+/, '');

describe('the rules', () => {
  /** The site's own pick, by its own code: src/pages/lines.ts chanceBlock, src/app/district.ts. */
  type SitePick = (
    place: { district: number | null; school: number; schools: number },
    closings: ClosingsFile,
    file: PredictionsFile,
    now: number,
  ) => {
    day: string | null;
    text: string | null;
    delay: string | null;
    waits: boolean;
    outlook: boolean;
  };
  let site: SitePick;
  let own: typeof Chance;
  before(async () => {
    own = await moduleOf<typeof Chance>('open/chance.ts');
    const { outputFiles } = await build({
      stdin: {
        resolveDir: new URL('../../web/src/', import.meta.url).pathname,
        loader: 'ts',
        contents: `
          import { headlineDay, waitsForNextDay } from './app/chance';
          import { format } from './copy-format';
          import { postedAny, schoolOutlook, schoolStatus } from './data/school-day';
          export default (place, closings, file, now) => {
            const at = new Date(now);
            const outlook = schoolOutlook({
              district: place.district, school: place.district === null ? place.school : null,
              directory: file.directory, shipped: true, predictions: file, now: at,
            });
            const none = { day: null, text: null, delay: null, waits: false, outlook: outlook !== null };
            if (outlook === null) return none;
            const each = Array.from({ length: place.schools }, (_, n) => schoolStatus({
              school: place.school + n, directory: file.directory, closings, covered: null,
              now: at, timeZone: outlook.timeZone,
            }));
            const is = (row) => row !== null && row !== 'open';
            const decided = {
              today: each.length > 0 && each.every((status) => is(status.today)),
              tomorrow: each.length > 0 && each.every((status) => is(status.tomorrow)),
            };
            const later = (status) => (status.later ?? []).map((row) => row.day);
            const any = decided.today || decided.tomorrow ||
              (each.length > 0 && later(each[0]).some((day) => each.every((s) => later(s).includes(day))));
            const head = headlineDay(outlook, decided, at);
            if (head !== null)
              return { ...none, day: head.day, text: format.chance(head.noSchool), delay: format.chance(head.delay) };
            return { ...none, waits: !any && waitsForNextDay(outlook, decided, at) };
          };`,
      },
      bundle: true,
      format: 'esm',
      target: 'es2022',
      platform: 'neutral',
      define: { 'import.meta.env': '{}' },
      write: false,
    });
    const code = Buffer.from(outputFiles[0]!.contents).toString('base64');
    site = ((await import(`data:text/javascript;base64,${code}`)) as { default: SitePick }).default;
  });

  it('pick the site’s own day and number, and none where the site has none', () => {
    // A small generator of its own, so that a failure comes again.
    let seed = 20_261_228;
    const next = (): number => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const of = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!;
    const zones = [
      'America/New_York',
      'America/Chicago',
      'America/Denver',
      'America/Phoenix',
      'America/Los_Angeles',
    ];
    const starts = ['2026-10-30', '2026-11-24', '2026-12-18', '2027-01-04', '2027-03-11'];
    const seen: Record<string, number> = {};
    for (let n = 0; n < 6_000; n++) {
      const now = Date.parse(`${of(starts)}T00:00:00Z`) + Math.floor(next() * 5 * 86_400) * 1_000;
      const made = now - Math.floor((next() < 0.9 ? next() * 95 : next() * 60 - 40) * MINUTE);
      // The file holds today and the next day by the Pacific clock.
      const first = new Date(made - 8 * 60 * MINUTE).toISOString().slice(0, 10);
      const second = new Date(Date.parse(first) + DAY).toISOString().slice(0, 10);
      // The schema allows a file of one day alone, though the pipeline writes two.
      const days = next() < 0.05 ? [first] : [first, second];
      const zone = of(zones);
      const chances = days.map((day): Outlook['days'][number] => {
        if (next() < 0.25) return null;
        const hour = (9 + next() * 7) * 60 * MINUTE;
        const bus = next() < 0.3 ? now : Date.parse(`${day}T00:00:00Z`) + hour;
        return [
          of([0.01, 0.014, 0.41, 0.985, 0.99, 0.01 + next() * 0.98]),
          of([0, 0.004, 0.2, 0.996, 1, next()]),
          ...(next() < 0.5 ? [iso(bus)] : []),
        ] as [number, number, string?];
      });
      const [id, school, schools] = of([
        ['2699990', positionOf(PINE[0]!), PINE.length],
        ['2699990', positionOf(PINE[3]!), 1],
        ['2699992', positionOf('269999200001'), 1],
        ['Z9999902', positionOf('Z9999902'), 1],
      ] as const);
      const listed = next() < 0.95 ? id : '2199990';
      const file = forecast(iso(made), days, { [listed]: { zone, days: chances } });
      const rows = (): Row[] => {
        const some = next();
        if (some < 0.55) return [];
        const status = (): Row['status'] => of([0, 1, 2, 3]);
        return SCHOOLS.filter(() => some > 0.7 || next() < 0.8).map((each) => ({
          id: each.id,
          status: status(),
        }));
      };
      const listedDays = [-1, 0, 1, 2, 3].map((k) =>
        new Date(Date.parse(first) + k * DAY).toISOString().slice(0, 10),
      );
      const posted = closings(
        iso(now - 2 * MINUTE),
        Object.fromEntries(listedDays.map((day) => [day, rows()])),
      );
      const place = { district: id.length === 8 ? null : districtPosition(id), school, schools };
      const theirs = site(place, posted, file, now);
      const ours = own.chanceAt(place, posted, file, now);
      const about = JSON.stringify({ n, now: iso(now), made: iso(made), zone, chances, id, ours });
      assert.deepEqual(
        [ours.day, ours.no_school_text, ours.delay_text],
        [theirs.day, theirs.text, theirs.delay],
        about,
      );
      assert.equal(['too_old', 'not_here'].includes(ours.why_none ?? ''), !theirs.outlook, about);
      if (ours.why_none === 'no_school_day') assert.ok(theirs.waits, about);
      if (theirs.waits) assert.ok(['no_school_day', 'not_yet'].includes(ours.why_none!), about);
      const kind = ours.why_none ?? 'a number';
      seen[kind] = (seen[kind] ?? 0) + 1;
    }
    for (const kind of ['a number', 'posted', 'no_school_day', 'not_yet', 'not_here', 'too_old'])
      assert.ok((seen[kind] ?? 0) > 50, `${kind}: ${seen[kind]}`);
  });

  it('never take a district without schools for one that is closed', () => {
    const file = forecast('2027-01-12T17:00:00Z', ['2027-01-12', '2027-01-13'], {
      '2699990': { zone: 'America/Detroit', days: [null, [0.41, 0.2]] },
    });
    const place = { district: districtPosition('2699990'), school: 0, schools: 0 };
    const chance = own.chanceAt(
      place,
      closings('2027-01-12T17:00:00Z', {}),
      file,
      ms('2027-01-12T17:10:00Z'),
    );
    assert.deepEqual([chance.day, chance.no_school], ['2027-01-13', 41]);
  });
});

describe('the answer', () => {
  const AT = '2027-01-12T22:01:54Z';
  const MADE = '2027-01-12T21:40:00Z';
  const DAYS = ['2027-01-12', '2027-01-13'];
  const WEDNESDAY = '2027-01-13';
  const EASTERN = 'America/Detroit';
  const all = (ids: readonly string[], status: Row['status'] = 0): Row[] =>
    ids.map((id) => ({ id, status }));
  const usual = () =>
    forecast(MADE, DAYS, {
      '2699990': {
        zone: EASTERN,
        days: [
          [0.62, 0.2],
          [0.412, 0.126],
        ],
      },
      '2699997': { zone: EASTERN, days: [null, null] },
      Z9999902: {
        zone: EASTERN,
        days: [
          [0.3, 0.1],
          [0.01, 0.004],
        ],
      },
    });

  let world: World;
  let api: Api;
  let owner: Asker;
  before(async () => {
    world = await startWorld();
    api = world.api;
    owner = await world.owner('2027-01-04T12:00:00Z');
  });
  after(() => api.close());

  let minute = 0;
  /**
   * Asks at AT, or a few days on so that nothing kept is used. `days` holds what is posted.
   */
  const ask = (question: string, days: Readonly<Record<string, readonly Row[]>> = {}, at = AT) => {
    world.host.closings = closings(iso(ms(at) - 73_000), days);
    return world.ask(`chance?${question}`, { key: owner.key, at });
  };
  /** Another copy of the Worker's time: what it kept of the last question is a minute old. */
  const later = (): string => iso(ms(AT) + (minute += 1) * 61_000);

  it('is the site’s number for one school or one district', async () => {
    world.host.forecast = usual();
    world.host.look();
    const r = await ask(`school=${PINE[0]}`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body, {
      school: {
        id: PINE[0],
        name: 'Pine Hollow Elementary',
        city: 'Pine Hollow',
        state: 'MI',
        district: { id: '2699990', name: 'Pine Hollow Area Schools' },
      },
      day: WEDNESDAY,
      no_school: 41,
      no_school_text: '41%',
      delay: 13,
      delay_text: '13%',
      why_none: null,
      comes_on: null,
      message: null,
      made_at: MADE,
      age_seconds: 1_314,
      calls: { cost: 0, used: null, left: null, starts_over: null },
      credit: 'Chances from Snowlight, https://snowlightmap.com',
      link: `https://snowlightmap.com/?school=${PINE[0]}`,
    });
    // Our own files alone, and no page.
    assert.deepEqual(
      new Set(world.host.look()),
      new Set([SITE_LIST, schoolAddress(PINE[0]!), CLOSINGS, partAddress('2699990')]),
    );
    const district = await ask('district=2699990');
    assert.deepEqual(district.body.district, {
      id: '2699990',
      name: 'Pine Hollow Area Schools',
      state: 'MI',
      schools: 12,
    });
    assert.deepEqual([district.body.day, district.body.no_school], [WEDNESDAY, 41]);
    assert.equal(district.body.link, 'https://snowlightmap.com/?district=2699990');
    // The part was read a moment ago.
    assert.deepEqual(world.host.look(), [districtAddress('2699990')]);
    // A private school has its own, and a chance is never a flat 0%.
    const own = await ask('school=Z9999902');
    assert.equal(own.body.school.district, null);
    assert.deepEqual(
      [own.body.day, own.body.no_school, own.body.no_school_text, own.body.delay_text],
      [WEDNESDAY, 1, '1%', '<1%'],
    );
    assert.deepEqual([r.rows[1], district.rows[1], own.rows[1]], [0, 0, 0]);
  });

  it('is never for a day that has something posted', async () => {
    world.host.forecast = usual();
    for (const status of [0, 1, 2, 3] as const) {
      const at = later();
      const posted = { [WEDNESDAY]: all([PINE[0]!], status) };
      const r = await ask(`school=${PINE[0]}`, posted, at);
      assert.deepEqual([r.body.day, r.body.no_school, r.body.why_none], [null, null, 'posted']);
      assert.match(r.body.message, /posted already\. Ask \/open\/v1\/closings\.$/);
      // Its neighbor and its district still have theirs: not every school is closed.
      const other = await ask(`school=${PINE[1]}`, posted, at);
      assert.equal(other.body.no_school, 41);
      assert.equal((await ask('district=2699990', posted, at)).body.no_school, 41);
    }
    const whole = await ask('district=2699990', { [WEDNESDAY]: all(PINE) }, later());
    assert.deepEqual([whole.body.no_school, whole.body.why_none], [null, 'posted']);
    // Early on a day that is closed, the chance is the next day's.
    world.host.forecast = forecast('2027-01-13T09:40:00Z', [WEDNESDAY, '2027-01-14'], {
      '2699990': {
        zone: EASTERN,
        days: [
          [0.9, 0.1],
          [0.22, 0.1],
        ],
      },
    });
    const early = '2027-01-13T10:00:00Z';
    assert.equal((await ask(`school=${PINE[0]}`, {}, early)).body.no_school, 90);
    const next = await ask(`school=${PINE[0]}`, { [WEDNESDAY]: all(PINE) }, '2027-01-13T10:05:00Z');
    assert.deepEqual([next.body.day, next.body.no_school], ['2027-01-14', 22]);
  });

  it('says why there is none', async () => {
    const off = (made: string, days: string[]) =>
      forecast(made, days, { '2699990': { zone: EASTERN, days: [null, null] } });
    world.host.forecast = usual();
    const here = await ask('district=2699991', {}, '2027-01-14T00:00:00Z').then(() =>
      ask('district=2699991', {}, later()),
    );
    assert.deepEqual([here.status, here.body.why_none], [200, 'not_here']);
    world.host.forecast = off('2027-01-15T17:40:00Z', ['2027-01-15', '2027-01-16']);
    const friday = await ask('district=2699990', {}, '2027-01-15T18:00:00Z');
    assert.deepEqual(
      [friday.body.day, friday.body.why_none, friday.body.comes_on, friday.body.message],
      [
        null,
        'no_school_day',
        '2027-01-17',
        'There is no school day ahead in our forecast. The chance for 2027-01-18 comes on 2027-01-17.',
      ],
    );
    world.host.forecast = off('2027-01-14T17:40:00Z', ['2027-01-14', '2027-01-15']);
    const odd = await ask('district=2699990', {}, '2027-01-14T18:00:00Z');
    assert.deepEqual([odd.body.why_none, odd.body.comes_on], ['not_yet', null]);
    world.host.forecast = usual();
    const old = await ask('district=2699990', {}, '2027-01-12T23:10:01Z');
    assert.deepEqual([old.body.why_none, old.body.no_school], ['too_old', null]);
    assert.equal(old.body.age_seconds, 5_401);
  });

  it('is an error, and no number, when a file is missing or of another directory', async () => {
    const part = partAddress('2699990');
    for (const [name, set, error] of [
      ['no part', () => world.host.odd.set(part, 404), 'try_again'],
      [
        'a part taken back',
        () => world.host.odd.set(part, '{"schema_version":1,"gone":true}'),
        'try_again',
      ],
      [
        'the wrong part',
        () => world.host.odd.set(part, JSON.stringify({ ...usual(), part: 5 })),
        'try_again',
      ],
      ['no closings', () => world.host.odd.set(CLOSINGS, 502), 'try_again'],
      [
        'another directory',
        () =>
          (world.host.forecast = {
            ...usual(),
            directory: { ...STAMP, generated_on: '2026-12-01' },
          } as PredictionsFile),
        'updating',
      ],
    ] as const) {
      world.host.forecast = usual();
      set();
      const r = await ask('district=2699990', {}, later());
      assert.deepEqual([r.status, r.body.error], [503, error], name);
      assert.equal(r.body.no_school, undefined);
      world.host.odd.clear();
    }
    world.host.forecast = usual();
    // Closings of hours ago can't tell whether the day is closed.
    world.host.closings = closings('2027-01-12T18:00:00Z', {});
    const at = later();
    const r = await world.ask('chance?district=2699990', { key: owner.key, at });
    assert.deepEqual([r.status, r.body.error], [503, 'no_fresh_data']);
  });

  it('is for one place at a time', async () => {
    world.host.forecast = usual();
    const at = '2027-01-20T22:00:00Z';
    for (const [question, message] of [
      ['state=mi', 'The chance is for one school or one district, not for a whole state.'],
      ['', 'Ask for one thing: school, district or state.'],
      [`school=${PINE[0]}&district=2699990`, 'Ask for one thing: school, district or state.'],
      [
        `school=${PINE[0]}&day=today`,
        'We do not know day. This address takes school, district and state.',
      ],
    ] as const) {
      const r = await ask(question, {}, at);
      assert.deepEqual([r.status, r.body.error, r.body.message], [400, 'bad_question', message]);
    }
    assert.equal((await ask('district=0299999', {}, at)).body.error, 'not_covered');
  });

  it('is asked of the parts, each at most once a minute', async () => {
    world.host.forecast = usual();
    const at = ms('2027-01-25T22:00:00Z');
    world.host.look();
    for (const seconds of [0, 20, 59, 61])
      await ask('district=2699990', {}, iso(at + seconds * 1_000));
    const parts = world.host.look().filter((url) => url.startsWith(PARTS));
    assert.deepEqual(parts, [partAddress('2699990'), partAddress('2699990')]);
  });
});

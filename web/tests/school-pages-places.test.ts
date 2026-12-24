/**
 * What a search finds beyond one school (docs/school-pages.md): the county and town pages
 * (src/pages/places.ts), a place's status and chance together (lines.ts placeStatus,
 * placeChance), one address for two pages of one school (build.ts samePages), the dates search
 * engines are given, and pages that send a visitor nowhere. The schools and districts are made up.
 */
import { describe, expect, it } from 'vitest';

import { buildPages } from '../src/pages/build';
import type { RawInputs } from '../src/pages/build';
import { pagesCopy, pagesFormat } from '../src/copy-pages';
import { KIND_FLAGS } from '../src/data/details-format';
import { placeChance, placeStatus } from '../src/pages/lines';
import type { Block } from '../src/pages/lines';
import { closings, directoryOf, NO_FIXES } from './fixtures/school-pages';
import type { FixtureRow, Row } from './fixtures/school-pages';

const SITE = 'https://snowlightmap.com';
const { private: PRIVATE, charter: CHARTER } = KIND_FLAGS;

interface Made {
  readonly id: string;
  readonly name: string;
  readonly flags?: number;
  /** Its district's NCES id and name; none for a private school. */
  readonly district?: readonly [id: string, name: string];
  readonly town: string;
  readonly county: string;
  readonly state?: string;
  readonly street?: string;
  readonly zip?: string;
  readonly grades?: readonly [low: string, high: string];
  /** The school it stands next to, by id. */
  readonly beside?: string;
}

function rowOf(made: Made, all: readonly Made[]): Row {
  const next = all.find((one) => one.id === made.beside);
  const ids = all.map((one) => one.id).sort();
  const [id = '', name = ''] = made.district ?? [];
  return [
    made.id,
    made.name,
    made.flags ?? 0,
    0,
    id,
    name,
    made.street ?? `${String(Number(made.id.slice(-3)))} Main St`,
    made.town,
    made.state ?? 'KS',
    made.zip ?? '66000',
    made.county,
    made.grades?.[0] ?? 'KG',
    made.grades?.[1] ?? '08',
    200,
    '9130000000',
    next === undefined ? [] : [[ids.indexOf(next.id), next.id, next.name, 500, -95, 39]],
  ];
}

const NORTHSIDE = ['2000010', 'Northside'] as const;
const SOUTHSIDE = ['2000020', 'Southside'] as const;
const LONE = ['2000030', 'Lone Prairie'] as const;
const ACADEMY = ['2000040', 'Bright Star Academy'] as const;

/**
 * Oak County: two districts in Millbrook, a charter school and a private one there too; one of
 * the two alone in Fairview. Elm County: one district.
 */
const TOWN: readonly Made[] = [
  {
    id: '200001000001',
    name: 'Alpha',
    district: NORTHSIDE,
    town: 'Millbrook',
    county: 'Oak County',
  },
  { id: '200001000002', name: 'Beta', district: NORTHSIDE, town: 'Fairview', county: 'Oak County' },
  {
    id: '200002000003',
    name: 'Gamma',
    district: SOUTHSIDE,
    town: 'Millbrook',
    county: 'Oak County',
  },
  { id: '200003000004', name: 'Delta', district: LONE, town: 'Elmwood', county: 'Elm County' },
  { id: '200003000005', name: 'Epsilon', district: LONE, town: 'Elmwood', county: 'Elm County' },
  {
    id: '200004000006',
    name: 'Bright Star Academy',
    flags: CHARTER,
    district: ACADEMY,
    town: 'Millbrook',
    county: 'Oak County',
  },
  { id: 'A0000007', name: 'Saint Anne', flags: PRIVATE, town: 'Millbrook', county: 'Oak County' },
];

const AT = '2026-12-01T12:00:00Z';
const DAY = '2026-12-01';

type Post = Omit<FixtureRow, 'school'> & { readonly id: string };

interface Live {
  /** Each district's chance of no school that day, by its NCES id; none for no storm. */
  readonly chances?: Readonly<Record<string, number>>;
  readonly posted?: readonly Post[];
  /** The same for the file's second day. */
  readonly next?: {
    readonly chances?: Readonly<Record<string, number>>;
    readonly posted?: readonly Post[];
  };
  /** The districts on a clock other than Central, by NCES id. */
  readonly clocks?: Readonly<Record<string, string>>;
  /** Private schools the predictions file leaves out, so their clock is not known. */
  readonly unknown?: readonly string[];
  /** When the closings file was made, where not when the pages are built. */
  readonly closingsAt?: string;
  readonly checked?: string;
  readonly at?: string;
  readonly days?: readonly [string, string];
  readonly season?: (at: ReadonlyMap<string, number>, stamp: unknown) => unknown;
}

function build(made: readonly Made[], live: Live = {}): Map<string, string> {
  const directory = directoryOf(made.map((one) => rowOf(one, made)));
  const { stamp, at } = directory;
  const when = live.at ?? AT;
  const days = live.days ?? [DAY, '2026-12-02'];
  const ids = [...new Set(made.flatMap((one) => one.district?.[0] ?? []))].sort();
  const rows = (posted: readonly Post[] | undefined): FixtureRow[] =>
    (posted ?? []).map(({ id, ...row }) => ({ ...row, school: at.get(id) ?? -1 }));
  const forecast = (id: string, chances: Live['chances']): unknown => {
    const chance = chances?.[id];
    return chance === undefined
      ? { state: 'no_threat' }
      : { state: 'forecast', p_no_school: chance, p_delay: 0, reasons: [] };
  };
  const raw: RawInputs = {
    ...directory,
    shard: () => directory.shard,
    fixes: NO_FIXES,
    alike: [],
    standing: null,
    closings: closings(
      live.closingsAt ?? live.checked ?? when,
      {
        [days[0]]: rows(live.posted),
        ...(live.next?.posted === undefined ? {} : { [days[1]]: rows(live.next.posted) }),
      },
      stamp,
    ),
    predictions: {
      schema_version: 1,
      generated_at: when,
      directory: stamp,
      days,
      districts: ids.map((id, district) => ({
        district,
        time_zone: live.clocks?.[id] ?? 'America/Chicago',
        days: [forecast(id, live.chances), forecast(id, live.next?.chances)],
      })),
      schools: made
        .filter((one) => one.district === undefined && live.unknown?.includes(one.id) !== true)
        .map((one) => ({ school: at.get(one.id), zone: 0, neighbors: [0], days: [0, 0] }))
        .sort((a, b) => (a.school ?? 0) - (b.school ?? 0)),
      zones: ['America/Chicago'],
      outlooks: [{ state: 'no_threat' }],
    },
    ...(live.season === undefined ? {} : { season: live.season(at, stamp) }),
    builtAt: new Date(live.checked ?? when),
    css: '/pages/page.0123456789.css',
  };
  const files = new Map<string, string>();
  buildPages(raw, (file, text) => {
    expect(files.has(file), file).toBe(false);
    files.set(file, text);
  });
  return files;
}

function pageAt(files: Map<string, string>, address: string): string {
  const text = files.get(`${address.slice(1)}index.html`);
  if (text === undefined) throw new Error(`no page at ${address}`);
  return text;
}

/** A page's part of this heading, an answer's section or a list's, as its lines read. */
function says(html: string, heading: string): string {
  const found = new RegExp(
    `<(?:section(?: class=s)?|div)><h2>${heading}</h2>(.*?)</(?:section|div)>`,
    'u',
  ).exec(html)?.[1];
  if (found === undefined) throw new Error(`no section ${heading}`);
  return found
    .replace(/<\/?(?:a|b|i|u|strong|time)(?: [^>]*)?>/gu, '')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

const addresses = (files: Map<string, string>, root: string): string[] =>
  [...files.keys()]
    .filter((file) => file.startsWith(`${root}/`))
    .map((file) => `/${file.replace(/index\.html$/u, '')}`)
    .sort();

const canonical = (html: string): string | undefined =>
  /<link rel="canonical" href="([^\s">]+)">/u.exec(html)?.[1];

/** Every address the sitemaps list, with its lastmod. */
function listed(files: Map<string, string>): Map<string, string | null> {
  const found = new Map<string, string | null>();
  for (const [file, xml] of files) {
    if (!file.startsWith('sitemaps/')) continue;
    for (const [, loc = '', at] of xml.matchAll(
      /<loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/gu,
    )) {
      expect(found.has(loc), loc).toBe(false);
      found.set(loc, at ?? null);
    }
  }
  return found;
}

describe('the county and town pages (src/pages/places.ts)', () => {
  const files = build(TOWN);

  it('are only for a place where two districts run regular schools', () => {
    // Elm County and Elmwood have one district, whose own page says it all; Fairview too.
    expect(addresses(files, 'counties')).toEqual(['/counties/ks/oak-county/']);
    expect(addresses(files, 'towns')).toEqual(['/towns/ks/millbrook/']);
    // A charter school's own "district" makes no second one.
    const charter = build(TOWN.filter((one) => one.district !== SOUTHSIDE));
    expect(addresses(charter, 'counties')).toEqual([]);
    expect(addresses(charter, 'towns')).toEqual([]);
  });

  it('list the place’s districts, their schools there, and its private and charter schools', () => {
    const town = pageAt(files, '/towns/ks/millbrook/');
    expect(town).toContain('<h1>School closings in Millbrook, KS</h1>');
    expect(town).toContain(
      '<title>Millbrook, KS: school closings, delays and snow day chance | Snowlight</title>',
    );
    expect(says(town, 'Districts')).toContain('Northside · 1 school here');
    expect(says(town, 'Districts')).toContain('Southside · 1 school here');
    expect(says(town, 'Districts')).not.toContain('Bright Star');
    const others = says(town, 'Private, charter and online schools');
    expect(others).toContain('Bright Star Academy');
    expect(others).toContain('Saint Anne');
    // A district's own schools are listed once, not with these.
    for (const school of ['Alpha', 'Gamma']) {
      expect(others).not.toContain(school);
      expect(says(town, 'Schools')).toContain(school);
    }
    // Beta is Northside's, but in Fairview.
    expect(town).not.toContain('Beta');
    expect(pageAt(files, '/counties/ks/oak-county/')).toContain('Beta');
  });

  it('are linked from their state, their districts and their schools, and in the sitemap', () => {
    const state = pageAt(files, '/schools/ks/');
    const alpha = pageAt(files, '/schools/ks/alpha-200001000001/');
    const north = pageAt(files, '/districts/ks/northside-2000010/');
    for (const address of ['/counties/ks/oak-county/', '/towns/ks/millbrook/']) {
      for (const html of [state, alpha, north]) expect(html).toContain(`<a href=${address}>`);
      expect(listed(files).has(`${SITE}${address}`), address).toBe(true);
    }
    // A county with no page is named, not linked.
    const delta = pageAt(files, '/schools/ks/delta-200003000004/');
    expect(delta).toContain('<dd>Elm County<dt>');
    expect(delta).not.toContain('/counties/');
  });

  it('make no town page where the town is its whole county', () => {
    const both = build([
      {
        id: '200001000001',
        name: 'Alpha',
        district: NORTHSIDE,
        town: 'Leoti',
        county: 'Oak County',
      },
      {
        id: '200002000003',
        name: 'Gamma',
        district: SOUTHSIDE,
        town: 'Leoti',
        county: 'Oak County',
      },
    ]);
    expect(addresses(both, 'counties')).toEqual(['/counties/ks/oak-county/']);
    expect(addresses(both, 'towns')).toEqual([]);
  });

  const inTown = (over: Partial<Made> & Pick<Made, 'id'>): Made => ({
    name: `School ${over.id.slice(-1)}`,
    town: 'Thornton',
    county: 'Oak County',
    zip: '66001',
    ...over,
  });

  it('count no prison system or office of education as a second district', () => {
    const second = (name: string): string[] =>
      addresses(
        build(
          TOWN.map((one) =>
            one.district === SOUTHSIDE ? { ...one, district: ['2000020', name] as const } : one,
          ),
        ),
        'towns',
      );
    for (const name of [
      'Department of Corrections',
      'Oak County Office of Education',
      'Oak ROE',
      'Ulster BOCES',
      'Division of Youth Service',
      'Region 6 Service Cooperative',
      'Bergen County Special Services School District',
      'Educational Services Commission of Oak County',
      'Oak County JDC',
      'School for the Deaf',
      'Western State Hospital',
      'Oak RESA',
      'Schools for the Severely Disabled',
      'Judicial Centers',
      'Oak Rehabilitation Center',
      'Oak County Jail Education Program',
      'Oak/Elm/Ash/Fir/Yew',
    ]) {
      expect(second(name), name).toEqual([]);
    }
    // Michigan's intermediate districts are told by their ids; elsewhere the letters are a real one.
    const michigan = (id: string): string[] =>
      addresses(
        build([
          inTown({ id: '260001000001', state: 'MI', district: ['2600010', 'Thornton'] }),
          inTown({ id: `${id}00002`, state: 'MI', district: [id, 'Kent ISD'] }),
        ]),
        'counties',
      );
    expect(michigan('2680620')).toEqual([]);
    expect(michigan('2600020')).toEqual(['/counties/mi/oak-county/']);
    for (const name of [
      'Oak ISD',
      'Oak ESD 4',
      'Oak County Special School District',
      'Blind Brook-Rye',
      'Oak Cooperative School District',
      'Oak Regional School District',
      'Oak/Elm/Ash',
    ]) {
      expect(second(name), name).toEqual(['/towns/ks/millbrook/']);
    }
  });

  it('leave out of a town the schools of another town of its name', () => {
    const at = (
      id: string,
      district: readonly [string, string],
      county: string,
      zip: string,
    ): Made => ({
      id,
      name: `School ${id.slice(-1)}`,
      district,
      town: 'West',
      county,
      zip,
    });
    const apart = [
      at('200001000001', NORTHSIDE, 'Oak County', '66010'),
      at('200002000003', SOUTHSIDE, 'Elm County', '67900'),
    ];
    expect(addresses(build(apart), 'towns')).toEqual([]);
    const near = [...apart, at('200003000004', LONE, 'Ash County', '66200')];
    const html = pageAt(build(near), '/towns/ks/west/');
    expect(html).toContain('School 4');
    expect(html).not.toContain('School 3');
  });

  it('keep a town’s own schools whose ZIP codes are far apart in one county', () => {
    const files = build([
      inTown({ id: '200001000001', district: NORTHSIDE, zip: '80229' }),
      inTown({ id: '200002000002', district: SOUTHSIDE, zip: '80229' }),
      inTown({ id: '200003000003', district: LONE, zip: '80602' }),
      // Another town of the name, in another county.
      inTown({ id: '200004000004', district: ACADEMY, zip: '81900', county: 'Far County' }),
      inTown({ id: '200002000005', district: SOUTHSIDE, town: 'Elsewhere' }),
      inTown({ id: '200002000006', district: SOUTHSIDE, town: 'Elsewhere' }),
    ]);
    const town = pageAt(files, '/towns/ks/thornton/');
    expect(town).toContain('3 districts · 3 schools');
    expect(town).toContain('School 3');
    // The school left out does not say it is on the page.
    expect(pageAt(files, '/schools/ks/school-4-200004000004/')).not.toContain(
      '/towns/ks/thornton/',
    );
    expect(pageAt(files, '/schools/ks/school-3-200003000003/')).toContain('/towns/ks/thornton/');
  });

  it('give no place a school whose address is far from where it stands', () => {
    const chain = ['2000050', 'Faraway'] as const;
    const files = build([
      inTown({ id: '200001000001', district: NORTHSIDE }),
      inTown({ id: '200002000002', district: SOUTHSIDE }),
      inTown({ id: '200002000003', district: SOUTHSIDE, town: 'Elsewhere' }),
      // Two in Far County: one by its address too, one with a Thornton address.
      inTown({
        id: '200005000004',
        district: chain,
        town: 'Farville',
        county: 'Far County',
        zip: '67900',
      }),
      inTown({ id: '200005000005', district: chain, county: 'Far County', beside: '200005000004' }),
      inTown({
        id: '200003000006',
        district: LONE,
        town: 'Farville',
        county: 'Far County',
        zip: '67900',
      }),
      // One that stands in a third county, its district and its address in Oak County.
      inTown({
        id: '200001000007',
        district: NORTHSIDE,
        county: 'Third County',
        beside: '200005000004',
      }),
      // A wrong ZIP code alone, next to a school of its town.
      inTown({ id: '200002000008', district: SOUTHSIDE, zip: '70001', beside: '200001000001' }),
    ]);
    const town = pageAt(files, '/towns/ks/thornton/');
    expect(town).toContain('2 districts · 3 schools');
    expect(town).not.toContain('Faraway');
    const far = pageAt(files, '/counties/ks/far-county/');
    expect(far).toContain('2 districts · 3 schools');
    expect(far).toContain('School 5');
    expect(addresses(files, 'counties')).not.toContain('/counties/ks/third-county/');
  });

  it('write an independent city’s name as a name', () => {
    const files = build(
      TOWN.map((one) => ({ ...one, county: one.county.replace('Oak County', 'Oak city') })),
    );
    expect(pageAt(files, '/counties/ks/oak-city/')).toContain(
      '<h1>School closings in Oak City, KS</h1>',
    );
  });

  it('give Connecticut the counties people name, not its planning regions', () => {
    const at = (id: string, town: string, district: readonly [string, string]): Made => ({
      id,
      name: `School ${id.slice(-1)}`,
      town,
      district,
      state: 'CT',
      zip: '06800',
      county: 'Western Connecticut Planning Region',
    });
    const files = build([
      at('090001000001', 'Danbury', ['0900010', 'Danbury']),
      at('090002000002', 'NORWALK', ['0900020', 'Norwalk']),
      at('090003000003', 'New Milford', ['0900030', 'New Milford']),
    ]);
    expect(addresses(files, 'counties')).toEqual(['/counties/ct/fairfield-county/']);
    const html = pageAt(files, '/counties/ct/fairfield-county/');
    expect(html).toContain('<h1>School closings in Fairfield County, CT</h1>');
    expect(html).not.toContain('New Milford');
    expect(pageAt(files, '/schools/ct/school-1-090001000001/')).toContain('>Fairfield County</a>');
  });

  it('name a big place that is nearly its whole county by its town, a small one by its county', () => {
    const place = (n: number): Made[] =>
      Array.from({ length: n }, (_, i) => ({
        id: `20000${i % 2 === 0 ? '1' : '2'}${String(i + 1).padStart(6, '0')}`,
        name: `School ${String(i + 1)}`,
        district: i % 2 === 0 ? NORTHSIDE : SOUTHSIDE,
        town: i === 0 ? 'Milbrook' : 'Millbrook',
        county: 'Oak County',
      })).sort((a, b) => (a.id < b.id ? -1 : 1));
    const small = build(place(20));
    expect(addresses(small, 'counties')).toEqual(['/counties/ks/oak-county/']);
    expect(addresses(small, 'towns')).toEqual([]);
    const big = build(place(80));
    expect(addresses(big, 'counties')).toEqual([]);
    expect(addresses(big, 'towns')).toEqual(['/towns/ks/millbrook/']);
  });

  it('put a town’s two spellings on one page, under the one more schools give', () => {
    const spelled = build([
      {
        id: '200001000001',
        name: 'Alpha',
        district: NORTHSIDE,
        town: 'St Marys',
        county: 'Oak County',
      },
      {
        id: '200002000002',
        name: 'Beta',
        district: SOUTHSIDE,
        town: 'St. Marys',
        county: 'Oak County',
      },
      {
        id: '200002000003',
        name: 'Gamma',
        district: SOUTHSIDE,
        town: 'St. Marys',
        county: 'Elm County',
      },
    ]);
    expect(pageAt(spelled, '/towns/ks/st-marys/')).toContain(
      '<h1>School closings in St. Marys, KS</h1>',
    );
  });

  it('put a town written short and whole on one page, by its whole name', () => {
    for (const [short, whole, address] of [
      ['Ft Worth', 'Fort Worth', 'fort-worth'],
      ['Mt. Prospect', 'Mount Prospect', 'mount-prospect'],
      ['Clinton TWP', 'Clinton Township', 'clinton-township'],
      ['N Oaks', 'North Oaks', 'north-oaks'],
    ] as const) {
      const files = build([
        inTown({ id: '200001000001', district: NORTHSIDE, town: short }),
        inTown({ id: '200002000002', district: SOUTHSIDE, town: short }),
        inTown({ id: '200002000003', district: SOUTHSIDE, town: whole, county: 'Elm County' }),
      ]);
      expect(addresses(files, 'towns'), short).toEqual([`/towns/ks/${address}/`]);
      const html = pageAt(files, `/towns/ks/${address}/`);
      expect(html).toContain(`<h1>School closings in ${whole}, KS</h1>`);
      expect(html).toContain('2 districts · 3 schools');
    }
    const saint = build([
      inTown({ id: '200001000001', district: NORTHSIDE, town: 'St Louis' }),
      inTown({ id: '200002000002', district: SOUTHSIDE, town: 'St Louis' }),
      inTown({
        id: '200002000003',
        district: SOUTHSIDE,
        town: 'Saint Louis',
        county: 'Elm County',
      }),
    ]);
    expect(addresses(saint, 'towns')).toEqual(['/towns/ks/st-louis/']);
    expect(pageAt(saint, '/schools/ks/school-3-200002000003/')).toContain('/towns/ks/st-louis/');
  });

  it('give New York City one page, for the five counties its boroughs are', () => {
    const NEW = { state: 'NY' } as const;
    const city = build([
      {
        ...NEW,
        id: '360001000001',
        name: 'P.S. 1',
        district: ['3600010', 'District 1'],
        town: 'Brooklyn',
        county: 'Kings County',
      },
      {
        ...NEW,
        id: '360002000002',
        name: 'P.S. 2',
        district: ['3600020', 'District 2'],
        town: 'Bronx',
        county: 'Bronx County',
      },
      {
        ...NEW,
        id: '360003000003',
        name: 'Albany High',
        district: ['3600030', 'Albany'],
        town: 'Albany',
        county: 'Albany County',
      },
    ]);
    const html = pageAt(city, '/towns/ny/new-york-city/');
    expect(html).toContain('District 1');
    expect(html).toContain('District 2');
    expect(html).not.toContain('Albany');
  });
});

describe('a place’s status and chance together (src/pages/lines.ts)', () => {
  const posted = [
    { id: '200001000001', status: 0, reason: 0, ago: 60 },
    { id: '200001000002', status: 0, reason: 0, ago: 60 },
    { id: '200002000003', status: 1, shift: 120, ago: 30 },
  ] as const;

  it('counts the schools of each status, for a district, a town, a county and a state', () => {
    const files = build(TOWN, { posted });
    expect(says(pageAt(files, '/districts/ks/northside-2000010/'), 'Latest status')).toContain(
      'Closed Tue, Dec 1: 2 of 2 schools',
    );
    const town = says(pageAt(files, '/towns/ks/millbrook/'), 'Latest status');
    expect(town).toContain('Closed Tue, Dec 1: 1 of 4 schools');
    expect(town).toContain('Delayed start Tue, Dec 1 · 2-hour delay: 1 of 4 schools');
    const county = says(pageAt(files, '/counties/ks/oak-county/'), 'Latest status');
    expect(county).toContain('Closed Tue, Dec 1: 2 of 5 schools');
    const state = says(pageAt(files, '/schools/ks/'), 'Latest status');
    expect(state).toContain('Closed Tue, Dec 1: 2 of 7 schools');
    // A district with nothing posted says so.
    expect(says(pageAt(files, '/districts/ks/lone-prairie-2000030/'), 'Latest status')).toContain(
      'No closing, delay or remote day posted for Tue, Dec 1.',
    );
  });

  it('counts all the delayed schools in one line, with a length only where they share it', () => {
    const late = (...shifts: (number | null)[]): Post[] =>
      ['200001000001', '200001000002', '200002000003'].map((id, i) => ({
        id,
        status: 1,
        shift: shifts[i] ?? null,
        ago: 30,
      }));
    const statusOf = (posted: Post[]): string =>
      says(pageAt(build(TOWN, { posted }), '/counties/ks/oak-county/'), 'Latest status');
    for (const mixed of [late(120, 60, null), late(null, 120, 120), late(120, null, 120)]) {
      expect(statusOf(mixed)).toMatch(/^Delayed start Tue, Dec 1: 3 of 5 schools Updated/u);
    }
    expect(statusOf(late(120, 120, 120))).toMatch(
      /^Delayed start Tue, Dec 1 · 2-hour delay: 3 of 5 schools Updated/u,
    );
  });

  it('dates a page by its news: a new file with the same chance does not move it', () => {
    const chances = { '2000010': 0.3 };
    const early = listed(build(TOWN, { chances, at: '2026-12-01T12:00:00Z' }));
    const late = listed(build(TOWN, { chances, at: '2026-12-01T12:30:00Z' }));
    expect([...early.values()].some((at) => at !== null)).toBe(true);
    expect(late).toEqual(early);
  });

  it('gives the lowest and the highest chance of its districts, and each one’s own', () => {
    const files = build(TOWN, { chances: { '2000010': 0.3, '2000020': 0.62 } });
    const town = pageAt(files, '/towns/ks/millbrook/');
    expect(says(town, 'Snow day chance')).toContain(
      'Chance of no school on Tue, Dec 1: from 30% to 62%, by district',
    );
    expect(says(town, 'Districts')).toContain('30% chance of no school Tue, Dec 1');
    expect(says(town, 'Districts')).toContain('62% chance of no school Tue, Dec 1');
    const same = build(TOWN, { chances: { '2000010': 0.3, '2000020': 0.3 } });
    expect(says(pageAt(same, '/towns/ks/millbrook/'), 'Snow day chance')).toContain(
      'Chance of no school on Tue, Dec 1: 30%',
    );
  });

  it('gives no chance for a day a district has decided', () => {
    // Most of Northside is closed; Southside is not.
    const files = build(TOWN, {
      chances: { '2000010': 0.9, '2000020': 0.3 },
      posted: posted.slice(0, 2),
    });
    expect(says(pageAt(files, '/districts/ks/northside-2000010/'), 'Snow day chance')).toContain(
      'A status is already posted, so there is no chance to show.',
    );
    const town = pageAt(files, '/towns/ks/millbrook/');
    expect(says(town, 'Snow day chance')).toContain(
      'Chance of no school on Tue, Dec 1 where nothing is posted yet: 30%',
    );
    expect(town).not.toContain('90%');
  });

  it('gives no chance for a day most of the place has a status for', () => {
    const files = build(TOWN, {
      chances: { '2000010': 0.9, '2000020': 0.3 },
      posted: [
        ...posted.slice(0, 2),
        { id: '200004000006', status: 0, reason: 0, ago: 60 },
        { id: 'A0000007', status: 0, reason: 0, ago: 60 },
      ],
    });
    const town = pageAt(files, '/towns/ks/millbrook/');
    expect(says(town, 'Latest status')).toContain('Closed Tue, Dec 1: 3 of 4 schools');
    // Its one open district's chance stands in the list below, so it is not said to have none.
    expect(says(town, 'Snow day chance')).toContain(
      'Chance of no school on Tue, Dec 1 where nothing is posted yet: 30%',
    );
    expect(says(town, 'Districts')).toContain('30% chance of no school Tue, Dec 1');
    expect(town).not.toContain('90%');
  });

  const NORTH = '/districts/ks/northside-2000010/';
  const COUNTY = '/counties/ks/oak-county/';
  const shut = (...ids: string[]): Post[] => ids.map((id) => ({ id, status: 0, ago: 30 }));
  const northside = shut('200001000001', '200001000002');
  const chanceOf = (files: Map<string, string>, address: string): string =>
    says(pageAt(files, address), 'Snow day chance');

  it('gives no chance the evening before for a day most of the place is posted closed on', () => {
    const files = build(TOWN, {
      at: '2026-12-01T23:30:00Z',
      chances: { '2000010': 0.9, '2000020': 0.9 },
      next: { chances: { '2000010': 0.9, '2000020': 0.4 }, posted: northside },
    });
    expect(says(pageAt(files, NORTH), 'Latest status')).toContain('Closed Wed, Dec 2: 2 of 2');
    expect(chanceOf(files, NORTH)).toContain(pagesCopy.chanceDecided);
    expect(chanceOf(files, COUNTY)).toContain('Wed, Dec 2 where nothing is posted yet: 40%');
  });

  it('sends the reader of a mostly closed district to the open school’s own page', () => {
    const third: Made = {
      id: '200001000009',
      name: 'Delta',
      district: NORTHSIDE,
      town: 'Fairview',
      county: 'Oak County',
      street: '9 Oak St',
    };
    const files = build([...TOWN, third], { chances: { '2000010': 0.34 }, posted: northside });
    // Two of its three are closed: "no chance to show" would be false of the third.
    expect(chanceOf(files, NORTH)).toContain(pagesCopy.chanceMostDecided);
    expect(chanceOf(files, '/schools/ks/delta-200001000009/')).toContain(': 34%');
    const all = build([...TOWN, third], {
      chances: { '2000010': 0.34 },
      posted: [...northside, ...shut('200001000009')],
    });
    expect(chanceOf(all, NORTH)).toContain(pagesCopy.chanceDecided);
  });

  it('says a day’s statuses in one line of a list, on a line of its own under the name', () => {
    const files = build(TOWN, {
      posted: [
        { id: '200001000001', status: 0, ago: 30 },
        { id: '200001000002', status: 1, ago: 30, shift: 120 },
        { id: '200002000003', status: 2, ago: 30 },
        { id: '200003000004', status: 3, ago: 30 },
      ],
    });
    expect(pageAt(files, '/schools/')).toContain(
      '<u>Tue,\u00a0Dec\u00a01, of\u00a07\u00a0schools: <b class=c>1\u00a0closed</b>, <b class=d>1\u00a0delayed</b>, <b class=r>1\u00a0remote</b>, <b class=e>1\u00a0dismissed\u00a0early</b></u>',
    );
    expect(pageAt(files, '/schools/ks/')).toContain(
      '</a> · <i>2 schools</i> · <u>Tue,\u00a0Dec\u00a01, of\u00a02\u00a0schools: <b class=c>1\u00a0closed</b>, <b class=d>1\u00a0delayed</b></u>',
    );
    expect(pageAt(files, NORTH)).toContain(
      '</a> · <i>Millbrook</i> · <b class=c>Closed <i>Tue,\u00a0Dec\u00a01</i></b>',
    );
  });

  it('says whose chance a district’s is where some or half of its schools are posted', () => {
    const files = build(TOWN, {
      chances: { '2000010': 0.6 },
      posted: shut('200001000001'),
    });
    expect(chanceOf(files, NORTH)).toContain(
      'Chance of no school on Tue, Dec 1 where nothing is posted yet: 60% · Delayed start',
    );
  });

  it('gives no chance for a closed day when the closings file is too old to be shown', () => {
    const files = build(TOWN, {
      closingsAt: '2026-12-01T10:20:00Z',
      chances: { '2000010': 0.9, '2000020': 0.3 },
      posted: northside,
    });
    expect(says(pageAt(files, NORTH), 'Latest status')).toBe(pagesCopy.statusMissing);
    expect(chanceOf(files, NORTH)).toContain(pagesCopy.chanceDecided);
    for (const address of [COUNTY, '/schools/ks/']) {
      expect(chanceOf(files, address), address).toContain('where nothing is posted yet: ');
      expect(pageAt(files, address), address).not.toContain('90%');
    }
  });

  it('keeps a closed day decided where one school’s clock is not known', () => {
    const files = build(TOWN, {
      unknown: ['A0000007'],
      chances: { '2000010': 0.9, '2000020': 0.3 },
      posted: northside,
    });
    expect(chanceOf(files, COUNTY)).toContain('Tue, Dec 1 where nothing is posted yet: 30%');
  });

  it('gives the next day’s range of every open district, one with a chance for today too', () => {
    const files = build(TOWN, {
      chances: { '2000010': 0.9, '2000020': 0.8 },
      next: { chances: { '2000010': 0.05, '2000020': 0.6 } },
      posted: [...northside, ...shut('200004000006')],
    });
    // Three of the county's five schools are closed today, so it speaks of tomorrow.
    expect(chanceOf(files, COUNTY)).toContain(
      'Chance of no school on Wed, Dec 2: from 5% to 60%, by district',
    );
  });

  it('speaks for the clock most of its districts are on past a school morning', () => {
    // 7:40 AM in the east, 6:40 AM in the center.
    const files = build(TOWN, {
      at: '2026-12-01T12:40:00Z',
      clocks: { '2000010': 'America/New_York', '2000020': 'America/New_York' },
      chances: { '2000010': 0.9, '2000020': 0.8, '2000030': 0.7 },
      next: { chances: { '2000010': 0.1, '2000020': 0.2, '2000030': 0.35 } },
    });
    expect(chanceOf(files, '/schools/ks/')).toContain('Wed, Dec 2: from 10% to 35%, by district');
  });

  it('says when chances are back past midnight on one of its clocks', () => {
    const files = build(TOWN, {
      at: '2026-12-24T05:40:00Z',
      days: ['2026-12-23', '2026-12-24'],
      clocks: { '2000010': 'America/New_York' },
    });
    expect(chanceOf(files, COUNTY)).toContain('Snow day chances are back Sun, Jan 3');
  });

  const block = (over: Partial<Block>): Block => ({
    lines: [],
    at: new Date('2027-01-12T05:30:00Z'),
    generatedAt: '2027-01-12T05:30:00Z',
    timeZone: 'America/New_York',
    ...over,
  });

  it('says the wait where some districts are decided and the others wait', () => {
    const wait = 'The chance for Mon, Jan 18 shows up here on Sun, Jan 17.';
    const decided = block({ lines: [pagesCopy.chanceDecided] });
    const mostly = block({ lines: [pagesCopy.chanceMostDecided] });
    expect(placeChance([decided, mostly])?.lines).toEqual([pagesCopy.chanceMostDecided]);
    expect(
      placeChance([decided, block({ lines: [wait], waitsFrom: '2027-01-12' })])?.lines,
    ).toEqual([wait]);
    expect(placeChance([decided, decided])?.lines).toEqual([pagesCopy.chanceDecided]);
    // A district whose chance cannot be told leaves the place's untold too.
    expect(placeChance([decided, null])).toBeNull();
  });

  it('counts a day only while it runs on every clock of the place, and tells most schools’ time', () => {
    // 12:30 AM Tuesday in the east, 11:30 PM Monday in the center.
    const row = { day: '2027-01-11', status: 'closed', detail: null } as const;
    const east = block({ rows: [], shown: '2027-01-12' });
    const center = block({ timeZone: 'America/Chicago', rows: [row], shown: '2027-01-12' });
    const both = placeStatus([east, center, center]);
    expect(both?.lines).toEqual([pagesFormat.nothingPosted('2027-01-12')]);
    expect(both?.timeZone).toBe('America/Chicago');
  });

  it('says when chances are back over winter break, and gives no number', () => {
    const files = build(TOWN, { at: '2026-12-24T18:00:00Z', days: ['2026-12-24', '2026-12-25'] });
    for (const address of [
      '/schools/ks/',
      '/counties/ks/oak-county/',
      '/towns/ks/millbrook/',
      '/districts/ks/northside-2000010/',
      '/schools/ks/alpha-200001000001/',
    ]) {
      const html = pageAt(files, address);
      expect(says(html, 'Snow day chance'), address).toContain(
        'Most schools are on winter break. Snow day chances are back Sun, Jan 3.',
      );
      expect(html, address).not.toMatch(/\d%/u);
    }
  });

  it('counts the schools that had a status this school year on their district’s page', () => {
    const files = build(TOWN, {
      season: (at, directory) => ({
        schema_version: 1,
        season: '2026-2027',
        since: '2026-10-01',
        through: '2026-11-30',
        directory,
        content_sha256: 'a'.repeat(64),
        gaps: [at.get('200001000002')],
        closed: [2],
        delayed: [0],
        remote: [0],
        early_dismissal: [0],
      }),
    });
    expect(says(pageAt(files, '/districts/ks/northside-2000010/'), 'Latest status')).toContain(
      'This school year, since Oct 1: a closing, delay, remote day or early dismissal at 1 of 2 schools.',
    );
    expect(says(pageAt(files, '/schools/ks/alpha-200001000001/'), 'Latest status')).not.toContain(
      'This school year',
    );
  });
});

describe('a page of many schools', () => {
  const files = build(TOWN, { posted: [{ id: '200001000001', status: 0, ago: 60 }] });
  const MAP = '<p class=m><a href=/>Open the live map</a>';

  it('has the button to the map near its top', () => {
    for (const address of [
      '/schools/',
      '/schools/ks/',
      '/schools/ks/private/',
      '/counties/ks/oak-county/',
      '/towns/ks/millbrook/',
    ]) {
      const html = pageAt(files, address);
      const body = html.slice(html.indexOf('</nav>'));
      expect(body, address).toContain(MAP);
      expect(body.indexOf(MAP), address).toBeLessThan(body.indexOf('<li><a '));
    }
  });

  it('has it above the chance, so a phone shows it with the status', () => {
    for (const address of [
      '/schools/ks/',
      '/schools/ks/alpha-200001000001/',
      '/towns/ks/millbrook/',
    ]) {
      const html = pageAt(files, address);
      const at = html.indexOf('<p class=m>');
      expect(at, address).toBeGreaterThan(html.indexOf('<h2>Latest status</h2>'));
      expect(at, address).toBeLessThan(html.indexOf('<h2>Snow day chance</h2>'));
    }
  });

  it('names what is closed first in a county and a town, then the other statuses, then the rest', () => {
    const storm = build(TOWN, {
      posted: [
        { id: '200002000003', status: 0, ago: 30 },
        { id: '200004000006', status: 1, ago: 30, shift: 120 },
      ],
    });
    const order = (html: string, words: readonly string[]): string[] =>
      [...words].sort((a, b) => html.indexOf(`>${a}</a>`) - html.indexOf(`>${b}</a>`));
    for (const address of ['/counties/ks/oak-county/', '/towns/ks/millbrook/']) {
      const html = pageAt(storm, address);
      expect(order(html, ['Northside', 'Southside']), address).toEqual(['Southside', 'Northside']);
      expect(order(html, ['Alpha', 'Gamma']), address).toEqual(['Gamma', 'Alpha']);
      expect(says(html, 'Private, charter and online schools'), address).toMatch(
        /^Bright Star Academy .*Delayed start.* Saint Anne/u,
      );
    }
    // With nothing posted, by name as ever.
    const calm = pageAt(build(TOWN), '/counties/ks/oak-county/');
    expect(order(calm, ['Southside', 'Northside'])).toEqual(['Northside', 'Southside']);
  });

  it('leads from the top of a state to its counties, towns and districts', () => {
    const state = pageAt(files, '/schools/ks/');
    for (const id of ['counties', 'towns', 'districts']) {
      expect(state).toContain(`<a href=#${id}>`);
      expect(state).toContain(`<div id=${id}>`);
    }
  });

  it('says when the statuses in the list of states were read', () => {
    const index = pageAt(files, '/schools/');
    expect(index).toContain(
      '<u class=c>Closed Tue,\u00a0Dec\u00a01: 1\u00a0of\u00a07\u00a0schools</u>',
    );
    expect(index).toContain('Updated <time datetime=2026-12-01T12:00:00Z>');
  });
});

describe('the date a page gives for its last change', () => {
  const lastmod = (live: Live, address = '/counties/ks/oak-county/'): string | null | undefined =>
    listed(build(TOWN, live)).get(`https://snowlightmap.com${address}`);
  const both = { chances: { '2000010': 0.6 }, next: { chances: { '2000010': 0.3 } } };

  it('is the start of the map’s day while the chance is for today', () => {
    // 6:00 AM Central: Dec 1 has been on the map since 3:30 PM the day before.
    expect(lastmod(both)).toBe('2026-11-30T21:30:00Z');
  });

  it('is 7:30 AM once the chance is for tomorrow, until the map’s next day at 3:30 PM', () => {
    expect(lastmod({ ...both, at: '2026-12-01T15:00:00Z' })).toBe('2026-12-01T13:30:00Z');
    expect(lastmod({ ...both, at: '2026-12-01T22:00:00Z' })).toBe('2026-12-01T21:30:00Z');
  });

  it('is midnight for tomorrow’s chance on a day off', () => {
    expect(lastmod({ next: both.next })).toBe('2026-12-01T06:00:00Z');
  });

  it('is the latest posting of a place’s schools', () => {
    const posted: Post[] = [
      { id: '200001000001', status: 0, ago: 60 },
      { id: '200001000002', status: 0, ago: 20 },
    ];
    expect(lastmod({ posted })).toBe('2026-12-01T11:40:00Z');
  });
});

describe('what search engines are told', () => {
  it('keeps two schools of one name and address whose grades say they are two', () => {
    const two = { flags: PRIVATE, town: 'Millbrook', county: 'Oak County', street: '9 Hill Rd' };
    const files = build([
      ...TOWN,
      { ...two, id: 'A0000008', name: 'Hill School', grades: ['PK', '08'] },
      { ...two, id: 'A0000009', name: 'Hill School', grades: ['09', '12'] },
      { ...two, id: 'A0000010', name: 'Hill School', grades: ['10', '11'] },
    ]);
    const [low, high, same] = ['8', '9', '10'].map(
      (n) => `/schools/ks/hill-school-A${n.padStart(7, '0')}/`,
    );
    expect(canonical(pageAt(files, low ?? ''))).toBe(`${SITE}${low ?? ''}`);
    expect(canonical(pageAt(files, high ?? ''))).toBe(`${SITE}${high ?? ''}`);
    expect(canonical(pageAt(files, same ?? ''))).toBe(`${SITE}${high ?? ''}`);
  });

  it('names one address where the list has a school twice, and lists only it', () => {
    const twice = { flags: PRIVATE, town: 'Millbrook', county: 'Oak County', street: '9 Hill Rd' };
    const files = build([
      ...TOWN,
      { ...twice, id: 'A0000008', name: 'Hill School' },
      { ...twice, id: 'A0000009', name: 'Hill School' },
      { ...twice, id: 'A0000010', name: 'Hill School', street: '80 Far Ave' },
    ]);
    const [first, second, other] = ['8', '9', '10'].map(
      (n) => `/schools/ks/hill-school-A${n.padStart(7, '0')}/`,
    );
    const sitemap = listed(files);
    expect(canonical(pageAt(files, first ?? ''))).toBe(`${SITE}${first ?? ''}`);
    expect(canonical(pageAt(files, second ?? ''))).toBe(`${SITE}${first ?? ''}`);
    expect(canonical(pageAt(files, other ?? ''))).toBe(`${SITE}${other ?? ''}`);
    expect(sitemap.has(`${SITE}${first ?? ''}`)).toBe(true);
    expect(sitemap.has(`${SITE}${second ?? ''}`)).toBe(false);
    expect(sitemap.has(`${SITE}${other ?? ''}`)).toBe(true);
    // A place of both counts it once, and both its pages link the place.
    expect(pageAt(files, '/towns/ks/millbrook/')).toContain('2 districts · 6 schools');
    expect(pageAt(files, '/towns/ks/millbrook/')).not.toContain(second);
    expect(pageAt(files, second ?? '')).toContain('/towns/ks/millbrook/');
    // What it says to machines names the same address.
    expect(pageAt(files, second ?? '')).toContain(`"url":"${SITE}${first ?? ''}"`);
    // A district that is one school of its own name: the school's page.
    const school = '/schools/ks/bright-star-academy-200004000006/';
    const district = '/districts/ks/bright-star-academy-2000040/';
    expect(canonical(pageAt(files, district))).toBe(`${SITE}${school}`);
    expect(sitemap.has(`${SITE}${district}`)).toBe(false);
    // The site links that page alone, and it names no district above it.
    expect(pageAt(files, '/schools/ks/')).toContain(`<a href=${school}>`);
    for (const address of ['/schools/ks/', '/towns/ks/millbrook/', school]) {
      expect(pageAt(files, address), address).not.toContain(district);
    }
    // Every other page is its own.
    for (const [file, html] of files) {
      if (!file.endsWith('index.html') || file.includes('/hill-') || file.includes('/bright-')) {
        continue;
      }
      expect(canonical(html), file).toBe(`${SITE}/${file.replace(/index\.html$/u, '')}`);
    }
  });

  it('dates a page by its news, not by when it was last checked', () => {
    const posted = [{ id: '200001000001', status: 0, reason: 0, ago: 60 }] as const;
    const early = listed(build(TOWN, { posted }));
    const alpha = `${SITE}/schools/ks/alpha-200001000001/`;
    const gamma = `${SITE}/schools/ks/gamma-200002000003/`;
    // Checked again 40 minutes on, with the same closing posted at the same minute.
    const later = listed(
      build(TOWN, {
        posted: [{ ...posted[0], ago: 100 }],
        checked: '2026-12-01T12:40:00Z',
      }),
    );
    expect(later.get(alpha)).toBe(early.get(alpha));
    expect(later.get(gamma)).toBe(early.get(gamma));
    for (const at of later.values()) expect(at ?? '').not.toBe('2026-12-01T12:40:00Z');
  });

  it('gives every page but the list of states its breadcrumb, as the page shows it', () => {
    const files = build(TOWN);
    const scripts = (html: string): Record<string, unknown>[] =>
      [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gu)].flatMap(
        (match) =>
          (JSON.parse(match[1] ?? '') as { '@graph': Record<string, unknown>[] })['@graph'],
      );
    const crumbs = (address: string): unknown =>
      scripts(pageAt(files, address)).find((data) => data['@type'] === 'BreadcrumbList')
        ?.itemListElement;
    expect(crumbs('/schools/')).toBeUndefined();
    expect(crumbs('/towns/ks/millbrook/')).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Schools', item: `${SITE}/schools/` },
      { '@type': 'ListItem', position: 2, name: 'Kansas', item: `${SITE}/schools/ks/` },
      { '@type': 'ListItem', position: 3, name: 'Millbrook' },
    ]);
  });

  it('keeps a visitor on a list, which the map has no view of', () => {
    const files = build(TOWN);
    for (const address of [
      '/schools/',
      '/schools/ks/',
      '/schools/ks/private/',
      '/counties/ks/oak-county/',
      '/towns/ks/millbrook/',
    ]) {
      expect(pageAt(files, address), address).not.toContain('location.replace');
    }
  });
});

describe('two districts of one name in a state', () => {
  it('are told apart by where they are, in the title and on the page', () => {
    const files = build([
      {
        id: '200001000001',
        name: 'Alpha',
        district: ['2000010', 'Union'],
        town: 'Millbrook',
        county: 'Oak County',
      },
      {
        id: '200002000002',
        name: 'Beta',
        district: ['2000020', 'Union'],
        town: 'Elmwood',
        county: 'Elm County',
      },
    ]);
    const [one, two] = ['/districts/ks/union-2000010/', '/districts/ks/union-2000020/'].map(
      (address) => pageAt(files, address),
    );
    expect(one).toMatch(/<title>[^<]*Millbrook/u);
    expect(two).toMatch(/<title>[^<]*Elmwood/u);
    expect(one).toContain('School district in Kansas · Millbrook · 1 school');
    expect(two).toContain('School district in Kansas · Elmwood · 1 school');
  });
});

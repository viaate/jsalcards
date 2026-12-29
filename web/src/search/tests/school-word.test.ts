// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { loadIndex } from '../decode';
import { encodeIndex } from '../encode';
import { SearchEngine } from '../engine';
import { searchSchools } from '../school-word';
import type { NearView, SearchRecord } from '../types';

// SYNTHETIC: every school, district and town here is made up.
const record = (
  kind: SearchRecord['kind'],
  id: string,
  name: string,
  sub: string,
  lat: number,
  lon: number,
  weight = 100,
): SearchRecord => ({ kind, id, name, sub, state: sub.slice(-2), lat, lon, weight });

const RECORDS: SearchRecord[] = [
  record('district', 'SYND1', 'Quenby School District', 'Oxfell, OH', 40, -82, 5000),
  record('school', 'SYNQ1', 'Quenby Elementary', 'Oxfell, OH', 40.01, -82.01),
  record('school', 'SYNQ2', 'Quenby Day School', 'Wrackby, MN', 45, -94, 900),
  record('school', 'SYNC1', 'Corvane High', 'Wrackby, MN', 45, -94, 1500),
  record('school', 'SYNC2', 'Corvane High School', 'Wrackby, MN', 45.1, -94.1, 30),
  record('school', 'SYNE1', 'Dellmarsh High', 'Wrackby, MN', 45, -94, 40),
  record('school', 'SYNE2', 'Dellmarsh High School of Art', 'Wrackby, MN', 45, -94.1, 900),
  // Enough schools of a town, all with the word, to fill every row.
  ...Array.from({ length: 20 }, (_, i) =>
    record(
      'school',
      `SYNT${String(i)}`,
      `Fennick ${String(i)} School`,
      'Tarrowby, TX',
      30,
      -97,
      900,
    ),
  ),
  record('school', 'SYNT99', 'Tarrowby Elementary', 'Tarrowby, TX', 30, -97, 20),
  record('school', 'SYNP1', 'Pellwick Christian Schools', 'Wrackby, MN', 45, -94, 30),
  record('school', 'SYNP2', 'Oxfell Christian', 'Pellwick, OH', 40, -82, 900),
  record('school', 'SYNV1', 'Tolverne High', 'Wrackby, MN', 45, -94, 40),
  record('school', 'SYNH1', 'Harlowe School', 'Wrackby, MN', 45, -94, 900),
  record('school', 'SYNH2', 'Marlowe Elementary', 'Oxfell, OH', 40, -82, 20),
];

const engine = new SearchEngine(loadIndex(encodeIndex(RECORDS).bytes));
const ids = (q: string, limit = 16, near?: NearView): string[] =>
  searchSchools(engine, q, limit, near).schools.map((hit) => hit.id);

describe('the word school typed after a name', () => {
  it.each(['quenby school', 'Quenby Schools', 'quenby school oh', 'quenby school, oxfell'])(
    '%j finds the school written without it',
    (q) => {
      const r = searchSchools(engine, q, 16);
      expect(r.query).toBe(q);
      expect(r.schools.map((hit) => hit.id)).toContain('SYNQ1');
    },
  );

  it('keeps what has every word first', () => {
    expect(ids('quenby school')).toEqual(['SYND1', 'SYNQ2', 'SYNQ1']);
    expect(ids('corvane high school')).toEqual(['SYNC2', 'SYNC1']);
    expect(ids('quenby school', 2)).toEqual(['SYND1', 'SYNQ2']);
  });

  it('puts the school whose whole name was typed ahead of longer names', () => {
    expect(ids('dellmarsh high school')).toEqual(['SYNE1', 'SYNE2']);
  });

  it('puts a school of the name ahead of the ones only in a town of the name', () => {
    expect(ids('tarrowby school')[0]).toBe('SYNT99');
    expect(ids('tarrowby school')).toHaveLength(16);
  });

  it('puts a name spelled as typed ahead of one a letter away', () => {
    expect(ids('marlowe school')).toEqual(['SYNH2', 'SYNH1']);
  });

  it('puts the school near the person ahead of the ones far away', () => {
    const near = { lat: 40, lon: -82, km: 40 };
    expect(ids('quenby school', 16, near)).toEqual(['SYND1', 'SYNQ1', 'SYNQ2']);
    expect(ids('corvane high school', 16, near)).toEqual(ids('corvane high school'));
  });

  it('counts "Schools" in a name as good as the "school" typed', () => {
    expect(ids('pellwick christian school')).toEqual(['SYNP1', 'SYNP2']);
  });

  it('changes no other text', () => {
    for (const q of [
      'quenby',
      'school',
      'the school',
      'school quenby',
      'quenby scho',
      'zzzz school',
      '',
      'tarrowby',
    ]) {
      expect(searchSchools(engine, q, 16), q).toEqual(engine.search(q, 16));
    }
  });
});

describe('a text that finds nothing as it is typed', () => {
  it.each([
    ['the Harlowe School', 'SYNH1'],
    ['Tolverne HS Wrackby', 'SYNV1'],
    ['the oxfell christian academy', null],
    ['Marlowe School District', null],
    ['Quenby Public School District', 'SYND1'],
    ['the Marlowe High School', null],
    ['the harlowe school, oh', null],
  ])('%j is asked again by the rule of the finder: %s', (q, id) => {
    const r = searchSchools(engine, q, 5);
    expect(r.query).toBe(q);
    expect(r.schools[0]?.id ?? null).toBe(id);
  });

  it('may still be in the middle of a word', () => {
    expect(ids('the harlow')).toContain('SYNH1');
  });
});

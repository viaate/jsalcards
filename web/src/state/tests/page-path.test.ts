/** The addresses of the school and district pages, as the map reads them (page-path.ts). */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { searchOf } from '../../app/opener';
import { isPageVisit } from '../../pwa/config';
import { frontPath, pagePlace } from '../page-path';

const SCHOOL = '/schools/ks/wrenwood-hill-school-201164001574/';
const PRIVATE = '/schools/ks/saint-example-academy-A1900000/';
const DISTRICT = '/districts/ks/wrenwood-public-schools-2011640/';
const OTHERS = [
  '/',
  '/index.html',
  '/schools/',
  '/schools/ks/',
  '/schools/ks/private/',
  '/schools/ks/names/wr.txt',
  '/schools/ids/2011640.txt',
  '/schools/ks/wrenwood-hill-school/',
  '/schools/ks/wrenwood-hill-school-2011640015741/',
  '/schools/ks/wrenwood-hill-school-201164001574/more/',
  '/schools/kansas/wrenwood-hill-school-201164001574/',
  '/about/',
];

describe('a page’s address', () => {
  it('says what the page is about by its form alone', () => {
    expect(pagePlace(SCHOOL)).toEqual({ kind: 'school', id: '201164001574' });
    expect(pagePlace(PRIVATE)).toEqual({ kind: 'school', id: 'A1900000' });
    expect(pagePlace(DISTRICT)).toEqual({ kind: 'district', id: '2011640' });
    // A server may leave the last slash off.
    expect(pagePlace(DISTRICT.slice(0, -1))?.id).toBe('2011640');
    for (const other of OTHERS) expect(pagePlace(other), other).toBeNull();
    // Seven digits are a district's id, and never a school's.
    expect(pagePlace('/schools/ks/wrenwood-2011640/')).toBeNull();
    expect(pagePlace('/districts/ks/wrenwood-201164001574/')).toBeNull();
  });

  it('is the front page’s with nothing open, and any other path is as it was', () => {
    expect(frontPath(SCHOOL)).toBe('/');
    expect(frontPath('/snow/')).toBe('/snow/');
  });

  it('is read alike by the page’s first scripts and the service worker, which cannot import it', () => {
    const html = readFileSync(path.resolve(import.meta.dirname, '../../../index.html'), 'utf8');
    // The mode kept on the device is for the bare address, never a page. (An address has no space, so
    // the text of the script's own test is read up to its end.)
    const tests = [...html.matchAll(/!\/(\S+?)\/\.test\(location\)/gu)].map(
      ([, source]) => new RegExp(source ?? '', 'u'),
    );
    expect(tests).toHaveLength(2);
    const [front, bare] = tests;
    const at = (address: string): string => `https://snow.test${address}`;
    for (const each of [
      SCHOOL,
      PRIVATE,
      DISTRICT,
      '/?school=201164001574',
      '/?at=1,2,3&district=2',
    ])
      expect([front?.test(at(each)), bare?.test(at(each))], each).toEqual([true, true]);
    for (const each of ['/', '/snow-map/', '/index.html'])
      expect([front?.test(at(each)), bare?.test(at(each))], each).toEqual([false, false]);
    // The front page's canonical address is a view's and a ZIP code's too, and no page's over the map.
    for (const each of ['/?at=38.123456,-94.654321,12', '/?zip=66208', '/?mode=flights', '/?near'])
      expect(front?.test(at(each)), each).toBe(false);
    for (const each of ['/?privacy', '/?terms', '/?how', '/?zip=66208&how'])
      expect(front?.test(at(each)), each).toBe(true);
    for (const each of [SCHOOL, PRIVATE, DISTRICT, ...OTHERS]) {
      const place = pagePlace(each);
      expect(searchOf({ pathname: each, search: '' }), each).toBe(
        place === null ? '' : `?${place.kind}=${place.id}`,
      );
      const visit = (mode: string, sameOrigin = true): boolean =>
        isPageVisit({
          url: new URL(each, 'https://snow.test'),
          request: { mode } as Request,
          sameOrigin,
        });
      expect(visit('navigate'), each).toBe(place !== null);
      expect(visit('cors') || visit('navigate', false), each).toBe(false);
    }
  });
});

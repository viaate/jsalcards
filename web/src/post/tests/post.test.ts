import { describe, expect, it } from 'vitest';

import { clearDistrict, pictureWords, postText, replyText, xLength } from '../../copy-post';
import type { ChanceStory, ClosingsStory } from '../../copy-post';
import { createDirectory } from '../../data/directory';
import type { Directory } from '../../data/directory';
import { districtLink } from '../story';
import type { SchoolDirectoryMeta } from '../../types/generated';
import { oneAddress } from '../../one-address';
import { foundFor, townTag } from '../find';
import { framing } from '../picture';
import { areaAround } from '../place';

const chance: ChanceStory = {
  kind: 'chance',
  place: 'Elmford',
  state: 'IN',
  area: true,
  district: null,
  day: '2027-01-07',
  when: 'tomorrow',
  updated: new Date('2027-01-06T22:10:00Z'),
  timeZone: 'America/New_York',
  snow: true,
  link: 'snowlightmap.com/?at=41.0882,-85.1428,11',
  tag: '#Elmford',
  low: '61',
  high: '70',
  districts: [
    { name: 'Elmford', number: '61' },
    { name: 'Birch County', number: '70' },
  ],
};
const closings: ClosingsStory = {
  ...chance,
  kind: 'closings',
  counts: [127, 31, 0, 0],
  schools: 200,
  districts: ['Elmford', 'Birch County', 'Oak Valley'],
};

/** A made-up directory: each school as [district, lon, lat]. */
function directoryOf(schools: readonly (readonly [number, number, number])[]): Directory {
  const districts = 1 + Math.max(...schools.map(([district]) => district));
  const numbers = Array.from({ length: districts }, (_, i) => i);
  const meta = {
    schema_version: 1,
    generated_on: '2026-10-14',
    count: schools.length,
    ids: schools.map((_, i) => `18000000${String(1000 + i)}`),
    names: schools.map((_, i) => `School ${String(i)}`),
    districts: {
      ids: numbers.map((i) => `180${String(1000 + i)}`),
      names: numbers.map((i) => `${['Elmford', 'Birch', 'Oak'][i] ?? 'Pine'} Community Schools`),
    },
  } as unknown as SchoolDirectoryMeta;
  return createDirectory(meta, {
    lngLat: Float64Array.from(schools.flatMap(([, lon, lat]) => [lon, lat])),
    district: Int32Array.from(schools.map(([district]) => district)),
    kind: new Uint8Array(schools.length),
  });
}
const spot = { lat: 41, lon: -85 };
const row = (district: number, count: number, lon: number): [number, number, number][] =>
  Array.from({ length: count }, (_, i) => [district, lon, 41 + i / 1000]);

describe('the words', () => {
  it('replies with the chance, the day and the link', () => {
    expect(replyText(chance)).toBe(
      'Schools in the Elmford area have a 61 to 70% chance of a snow day tomorrow (Thu, Jan 7).\n' +
        'See your school: snowlightmap.com/?at=41.0882,-85.1428,11',
    );
    const one = { ...chance, area: false, high: '61' };
    expect(replyText(one)).toMatch(/^Elmford has a 61% chance of a snow day tomorrow/u);
    expect(replyText({ ...one, low: '8', high: '8' })).toContain('has an 8% chance');
    expect(replyText({ ...one, low: '<1', high: '<1' })).toContain('less than a 1% chance');
    expect(replyText({ ...one, low: '<1', high: '3' })).toContain('up to a 3% chance');
    expect(replyText({ ...one, snow: false })).toContain('chance of no school tomorrow');
  });

  it('posts the chance with each district and the hashtags', () => {
    expect(postText(chance)).toBe(
      [
        'Elmford area, Indiana: 61 to 70% chance of a snow day tomorrow',
        '',
        '• Elmford 61%, Birch County 70%',
        'For Thu, Jan 7. Updated 5:10 PM ET',
        'See your school: snowlightmap.com/?at=41.0882,-85.1428,11',
        '#INwx #Elmford #SnowDay',
      ].join('\n'),
    );
  });

  it('posts the closings, and says the day they are for', () => {
    const today = postText({ ...closings, when: 'today' });
    expect(today).toContain('Elmford area, Indiana: school closings today');
    expect(today).toContain('• 127 schools closed (63% of area schools)\n• 31 delayed\n');
    expect(today).toContain('Updated 5:10 PM ET, Thu, Jan 7');
    expect(today).toContain('#INwx #Elmford #SchoolClosings #SnowDay');
    expect(postText(closings)).toContain('For Thu, Jan 7. Updated 5:10 PM ET');
    expect(postText({ ...closings, snow: false })).not.toContain('SnowDay');
    const whole = { ...closings, area: false, district: 'Birch County', schools: 127 };
    expect(postText(whole)).toContain('• Birch County: all 127 schools closed');
  });

  it('fits a post, a link counted as X counts it', () => {
    expect(xLength('See: snowlightmap.com/?at=41.0882,-85.1428,11')).toBe(5 + 23);
    expect(xLength('• a')).toBe(4);
    const long = 'Upper Northwestern Birch County Consolidated';
    const districts = [1, 2, 3, 4].map((n) => ({ name: `${long} ${String(n)}`, number: '61' }));
    for (const text of [
      postText({ ...chance, districts }),
      postText({ ...closings, districts: districts.map(({ name }) => name) }),
    ]) {
      expect(xLength(text)).toBeLessThanOrEqual(280);
    }
  });

  it('writes a district so nobody takes it for one school', () => {
    expect(clearDistrict('Kern High', 25)).toBe('Kern High district');
    expect(clearDistrict('Billings Elementary', 25)).toBe('Billings Elementary district');
    expect(clearDistrict('Greece Central', 25)).toBe('Greece Central district');
    expect(clearDistrict('Fort Wayne', 25)).toBe('Fort Wayne');
    expect(clearDistrict('Highland', 25)).toBe('Highland');
    expect(clearDistrict('Oak Charter School', 1)).toBe('Oak Charter School');
  });

  it('puts the same number on the picture', () => {
    expect(pictureWords(chance).number).toBe('61–70%');
    expect(pictureWords({ ...chance, high: '61' }).number).toBe('61%');
    expect(pictureWords(chance).when).toEqual(['Tomorrow (Thu, Jan 7)', 'Updated 5:10 PM ET']);
    expect(pictureWords({ ...closings, when: 'today' })).toMatchObject({
      number: '127',
      words: ['schools', 'closed'],
      when: ['Thu, Jan 7 · 5:10 PM ET'],
      status: 0,
    });
  });
});

describe('the place', () => {
  it('takes a small town as its one district, whole', () => {
    // Its schools in the middle, one of them far out; another district's 6 miles off.
    const town = directoryOf([...row(0, 4, -85), [0, -85.3, 41], ...row(1, 10, -85.12)]);
    const area = areaAround(town, spot);
    expect(area).toMatchObject({ districts: [0], area: false });
    expect(area?.schools).toHaveLength(5);
  });

  it('takes a city as the districts around it, the biggest first', () => {
    const city = directoryOf([...row(0, 30, -85), ...row(1, 12, -85.1), ...row(2, 1, -85.1)]);
    expect(areaAround(city, spot)).toMatchObject({ districts: [0, 1], area: true });
  });

  it('looks farther out where it is rural, and finds nothing where no school is', () => {
    const rural = directoryOf(row(0, 3, -85.3));
    expect(areaAround(rural, spot)?.districts).toEqual([0]);
    expect(areaAround(rural, { lat: 45, lon: -100 })).toBeNull();
  });

  it('links to the district where there is one, else to the town on the map', () => {
    const hit = { kind: 'city', id: '1', state: 'IN', ...spot } as const;
    const shown = { name: 'Elmford', sub: 'Indiana' };
    const one = directoryOf(row(0, 4, -85));
    const town = foundFor(one, hit, shown, true);
    expect(town?.place.link).toBe(districtLink(one, 0));
    expect(town?.place.link).toMatch(/^snowlightmap\.com\/.*\b1801000\/?$/u);
    const city = directoryOf([...row(0, 30, -85), ...row(1, 12, -85.1)]);
    expect(foundFor(city, hit, shown, true)?.place.link).toBe('snowlightmap.com/?at=41,-85,11');
  });

  it('links to a district’s page in a state where that is its one address', () => {
    const { meta } = directoryOf(row(0, 1, -85));
    const inOhio = {
      meta: { ...meta, districts: { ids: ['3901000'], names: ['Elmford Community Schools'] } },
    } as unknown as Directory;
    // Whichever Ohio is by now (one-address.ts).
    expect(districtLink(inOhio, 0)).toBe(
      oneAddress('oh')
        ? 'snowlightmap.com/districts/oh/elmford-community-schools-3901000/'
        : 'snowlightmap.com/?district=3901000',
    );
  });

  it('tags a town with its state where the name alone is another place', () => {
    expect(townTag('Fort Wayne', 'IN', true)).toBe('#FortWayne');
    expect(townTag('Fort Wayne', 'TX', false)).toBe('#FortWayneTX');
    expect(townTag('Reading', 'PA', true)).toBe('#ReadingPA');
    expect(townTag('St. Paul', 'MN', true)).toBe('#StPaul');
  });

  it('frames the schools right of the words', () => {
    const marks = row(0, 5, -85).map(([, lon, lat]) => ({ lon, lat, status: null }));
    const view = framing(marks);
    expect(view.zoom).toBe(11.5);
    // The map's middle is west of them, so they sit on the right.
    expect(view.lon).toBeLessThan(-85);
  });
});

import { describe, expect, it } from 'vitest';

import { habitCopy, message, pictureProof, proofLines } from '../../copy-habit';

describe('the picture of How cooked are you', () => {
  it('says the same counts as the sentences in the panel', () => {
    expect(proofLines('public', 3, 12, 0, 9)).toEqual([
      'Its district had no school on 3 of 12 storm days.',
      'Districts nearby: about 9 of the same 12.',
    ]);
    expect(pictureProof('public', 3, 12, 0, 9, 5)).toEqual({
      title: 'Storm days with no school, from 5 winters',
      counts: [
        ['3 of 12', 'Its district'],
        ['about 9', 'Districts nearby'],
      ],
    });
  });

  it('says days at home, one winter, and nearly all or almost none nearby', () => {
    expect(pictureProof('private', 5, 12, 2, 12, 1)).toEqual({
      title: 'Storm days with no school in the building, from 1 winter',
      counts: [
        ['5 of 12', 'This school'],
        ['nearly all', 'Districts nearby'],
      ],
    });
    expect(pictureProof('district', 6, 12, 0, 0, 5).counts).toEqual([
      ['6 of 12', 'This district'],
      ['almost none', 'Districts nearby'],
    ]);
  });

  it('refuses a row that does not add up', () => {
    expect(() => pictureProof('public', 13, 12, 0, 9, 5)).toThrow(RangeError);
    expect(() => pictureProof('public', 1, 5, 0, 3, 5)).toThrow(RangeError);
  });

  it('has 25 different phrases', () => {
    expect(new Set(Object.values(habitCopy.phrases).flat()).size).toBe(25);
  });

  it('says what a district did as the district, at every count', () => {
    const own = (none: number, home = 0): string => proofLines('district', none, 12, home, 6)[0];
    expect(own(3)).toBe('This district had no school on 3 of 12 storm days.');
    expect(own(3, 1)).toBe('This district had no school in the building on 3 of 12 storm days.');
    expect(own(0)).toBe('This district had school on all 12 storm days.');
    expect(own(12)).toBe('On all 12 storm days, this district had no school.');
  });

  it('never counts a day as closed: school at home is no school in the building, not a closing', () => {
    for (const whose of ['public', 'district', 'private'] as const) {
      for (const [none, home] of [
        [0, 0],
        [4, 0],
        [4, 2],
        [12, 0],
        [12, 12],
      ] as const) {
        for (const near of [0, none, 6, 12]) {
          const all = [
            ...proofLines(whose, none, 12, home, near),
            JSON.stringify(pictureProof(whose, none, 12, home, near, 5)),
          ].join(' ');
          expect(all).not.toMatch(/clos/iu);
        }
      }
    }
  });

  it('sends the words of its tier, with the place’s full name, about a school or a district', () => {
    const sent = new Set<string>();
    for (const tier of [1, 2, 3, 4, 5] as const) {
      const school = message(tier, 'public', 'Maple Street School');
      const district = message(tier, 'district', 'Maple Street Schools');
      expect(school).toContain('at Maple Street School. My school is ');
      expect(district).toContain('at Maple Street Schools. My district is ');
      for (const each of [school, district]) {
        expect(each.endsWith('How cooked are you?')).toBe(true);
        sent.add(each);
      }
    }
    expect(sent.size).toBe(10);
    // A name that ends with a full stop does not get a second one.
    expect(message(1, 'public', 'Maple Street Elem.')).toContain('at Maple Street Elem. My');
  });
});

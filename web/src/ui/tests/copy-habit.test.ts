import { describe, expect, it } from 'vitest';

import { habitCopy, pictureProof, proofLines } from '../../copy-habit';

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
});

/** Which chances the post page never calls a snow day. The day here is made up. */
import { describe, expect, it } from 'vitest';

import type { PredictionsFile } from '../../types/generated';
import { coldAlone } from '../story';

const DAY = '2027-01-12';

const said = (base: object, reasons: readonly object[] = []): boolean =>
  coldAlone(
    {
      days: [DAY],
      districts: [
        { district: 3, days: [{ state: 'forecast', p_no_school: 0.56, why: { base, reasons } }] },
      ],
    } as unknown as PredictionsFile,
    3,
    DAY,
  );

describe('a chance for cold alone', () => {
  it('is one that a very cold morning gives, a snow alert out for the day or not', () => {
    const cold = { kind: 'cold_morning', points: 56, feels: -14 };
    expect(said(cold)).toBe(true);
    expect(said({ ...cold, weather: 'advisory' })).toBe(true);
    expect(said({ ...cold, alert: 'winter_storm_warning' })).toBe(true);
  });

  it('is a cold warning day’s, and no snow alert’s or plain day’s', () => {
    expect(said({ kind: 'cold_start', points: 80, weather: 'cold' })).toBe(true);
    expect(said({ kind: 'cold_start', points: 80, alert: 'winter_storm_warning' })).toBe(false);
    expect(said({ kind: 'class', points: 40, weather: 'advisory' })).toBe(false);
    expect(said({ kind: 'similar_days', points: 1 })).toBe(false);
    expect(said({ kind: 'similar_days', points: 1 }, [{ kind: 'snow_total', points: 9 }])).toBe(
      false,
    );
    expect(coldAlone(null, 3, DAY)).toBe(false);
  });
});

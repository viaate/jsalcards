import { describe, expect, it } from 'vitest';

import { FLIGHTS_SWITCH, flightsSwitch } from '../tools/flights-switch';
import { FLIGHTS_ON, MODES } from '../src/modes/registry';

describe('the Flights switch (tools/flights-switch.ts)', () => {
  it('is FLIGHTS_SWITCH unless a build says VITE_FLIGHTS=on or off', () => {
    expect(flightsSwitch({})).toBe(FLIGHTS_SWITCH);
    expect(flightsSwitch({ VITE_FLIGHTS: '' })).toBe(FLIGHTS_SWITCH);
    expect(flightsSwitch({ VITE_FLIGHTS: 'on' })).toBe('on');
    expect(flightsSwitch({ VITE_FLIGHTS: ' off ' })).toBe('off');
    expect(() => flightsSwitch({ VITE_FLIGHTS: 'maybe' })).toThrow(/not on or off/u);
  });

  it('is off for the launch: Flights shows only once the lead turns it on', () => {
    expect(FLIGHTS_SWITCH).toBe('off');
  });

  it('leaves the registry whole in the tests, which carry every mode', () => {
    expect(FLIGHTS_ON).toBe(true);
    expect(MODES.map((mode) => mode.key)).toEqual(['schools', 'flights']);
  });
});

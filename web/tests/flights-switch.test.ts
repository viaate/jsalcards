import { describe, expect, it } from 'vitest';

import { FLIGHTS_SWITCH, flightsSwitch } from '../tools/flights-switch';
import { FLIGHTS_ON, MODES } from '../src/modes/registry';
import { PARTS, SHOWN } from '../../status/shared/types.ts';

describe('the Flights switch (tools/flights-switch.ts)', () => {
  it('is FLIGHTS_SWITCH unless a build says VITE_FLIGHTS=on or off', () => {
    expect(flightsSwitch({})).toBe(FLIGHTS_SWITCH);
    expect(flightsSwitch({ VITE_FLIGHTS: '' })).toBe(FLIGHTS_SWITCH);
    expect(flightsSwitch({ VITE_FLIGHTS: 'on' })).toBe('on');
    expect(flightsSwitch({ VITE_FLIGHTS: ' off ' })).toBe('off');
    expect(() => flightsSwitch({ VITE_FLIGHTS: 'maybe' })).toThrow(/not on or off/u);
  });

  it('is where the lead set it: off for the launch, on once Flights is ready', () => {
    expect(FLIGHTS_SWITCH).toBe('off');
  });

  it('is the status page’s too: it shows Flights exactly when the site does (docs/status.md)', () => {
    expect(SHOWN.includes('flights')).toBe(FLIGHTS_SWITCH === 'on');
    expect(SHOWN).toEqual(PARTS.filter((part) => part !== 'flights' || FLIGHTS_SWITCH === 'on'));
  });

  it('leaves the registry whole in the tests, which carry every mode', () => {
    expect(FLIGHTS_ON).toBe(true);
    expect(MODES.map((mode) => mode.key)).toEqual(['schools', 'flights']);
  });
});

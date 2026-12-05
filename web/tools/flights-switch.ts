/**
 * Whether this build shows Flights (docs/flights.md): the mode switch, the Flights mode and its
 * alert choices in Settings. THE SWITCH is FLIGHTS_SWITCH: "on" shows Flights, "off" leaves the
 * page Schools alone, with no Flights code in any script it loads and no switch in the strip. A
 * build can still say VITE_FLIGHTS=on or off, as every e2e build of the map does (on), so the
 * flip changes no test. vite.config.ts hands the answer to the page as __FLIGHTS__
 * (src/modes/registry.ts FLIGHTS_ON). The status page follows it too: its Flights part, and
 * Flights in its /api/status, show only while it is "on" (status/shared/types.ts SHOWN), and a
 * change to this file deploys the status page as well as the site (docs/status.md).
 *
 * Set "off" for the launch on the lead's call (Nov 30, 2026: Flights launches only when it is
 * ready); turning Flights on is this one line (docs/flights.md, "Turning Flights on").
 */
export const FLIGHTS_SWITCH: FlightsSwitch = 'off';

export type FlightsSwitch = 'on' | 'off';

/** The switch for a build: VITE_FLIGHTS if it says on or off, else FLIGHTS_SWITCH. */
export function flightsSwitch(env: Readonly<Record<string, string | undefined>>): FlightsSwitch {
  const given = env.VITE_FLIGHTS?.trim() ?? '';
  if (given === '') return FLIGHTS_SWITCH;
  if (given !== 'on' && given !== 'off') {
    throw new Error(`flights-switch: VITE_FLIGHTS is "${given}", not on or off`);
  }
  return given;
}

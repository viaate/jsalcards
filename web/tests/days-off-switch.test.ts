import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { daysOffServed, PREDICT_CONFIG } from '../tools/days-off-switch';

describe('the days-off switch (tools/days-off-switch.ts)', () => {
  const config = readFileSync(PREDICT_CONFIG, 'utf8');

  const line = /(\n {2}days_off:\n {4}mo:\n)( {6}serve: "(?:on|off)")/u;
  const set = (said: string, from = config): string => from.replace(line, `$1      ${said}`);

  it('reads the forecast’s own settings, wherever the switch is: turning it is one line', () => {
    expect(config).toMatch(line);
    expect(daysOffServed()).toBe(daysOffServed(config));
  });

  it('follows that one line, and no other switch in the file', () => {
    expect(daysOffServed(set('serve: "on"'))).toBe(true);
    expect(daysOffServed(set('serve: "off"'))).toBe(false);
    // Every other switch there turned the other way moves nothing.
    expect(
      daysOffServed(set('serve: "off"', config.replaceAll(/serve: "off"/gu, 'serve: "on"'))),
    ).toBe(false);
    expect(
      daysOffServed(set('serve: "on"', config.replaceAll(/serve: "on"/gu, 'serve: "off"'))),
    ).toBe(true);
  });

  it('refuses what the pipeline refuses: a bare word, another word, no line or two', () => {
    for (const said of ['serve: off', 'serve: "maybe"', 'served: "off"']) {
      expect(() => daysOffServed(set(said))).toThrow(/no one line/u);
    }
    expect(() => daysOffServed(set('serve: "off"\n      serve: "on"'))).toThrow(/no one line/u);
    expect(() => daysOffServed('')).toThrow(/no one line/u);
  });
});

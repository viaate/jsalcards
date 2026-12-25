import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { dayAfterLent } from '../tools/day-after-switch';
import { PREDICT_CONFIG } from '../tools/days-off-switch';

describe('the switch of the day after a closing (tools/day-after-switch.ts)', () => {
  const config = readFileSync(PREDICT_CONFIG, 'utf8');

  const line = /^ {2}day_after_lent: "(?:on|alert_days|off)"/mu;
  const set = (said: string, from = config): string => from.replace(line, `  ${said}`);

  it('reads the forecast’s own settings, wherever the switch is: turning it is one line', () => {
    expect(config).toMatch(line);
    expect(dayAfterLent()).toBe(dayAfterLent(config));
  });

  it('follows that one line, and no other switch in the file', () => {
    for (const to of ['off', 'alert_days', 'on'] as const) {
      expect(dayAfterLent(set(`day_after_lent: "${to}"`))).toBe(to);
    }
    // Every other switch there turned the other way moves nothing.
    expect(
      dayAfterLent(set('day_after_lent: "off"', config.replaceAll(/: "off"/gu, ': "on"'))),
    ).toBe('off');
    expect(
      dayAfterLent(set('day_after_lent: "on"', config.replaceAll(/: "on"/gu, ': "off"'))),
    ).toBe('on');
  });

  it('refuses what the pipeline refuses: a bare word, another word, no line or two', () => {
    for (const said of [
      'day_after_lent: off',
      'day_after_lent: alert_days',
      'day_after_lent: "maybe"',
      'day_after_loaned: "off"',
      'day_after_lent: "off"\n  day_after_lent: "on"',
    ]) {
      expect(() => dayAfterLent(set(said))).toThrow(/no one line/u);
    }
    expect(() => dayAfterLent('')).toThrow(/no one line/u);
  });
});

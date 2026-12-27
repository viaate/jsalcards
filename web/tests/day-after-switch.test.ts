import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { dayAfterHigh, dayAfterLent } from '../tools/day-after-switch';
import { PREDICT_CONFIG } from '../tools/days-off-switch';

describe('the switches of the day after a closing (tools/day-after-switch.ts)', () => {
  const config = readFileSync(PREDICT_CONFIG, 'utf8');

  const line = /^ {2}day_after_lent: "(?:on|alert_days|off)"/mu;
  const high = /^( {2}day_after_high:\n(?: {4,}#.*\n)*) {4}serve: "(?:on|off)"/mu;
  const set = (said: string, from = config): string => from.replace(line, `  ${said}`);
  const byHigh = (said: string, from = config): string => from.replace(high, `$1    ${said}`);
  const off = byHigh('serve: "off"');

  it('reads the forecast’s own settings, wherever the switches are: turning one is one line', () => {
    expect(config).toMatch(line);
    expect(config).toMatch(high);
    expect(dayAfterLent()).toBe(dayAfterLent(config));
  });

  it('says that the day follows its forecast high while that switch is on, whatever the other says', () => {
    for (const to of ['off', 'alert_days', 'on'] as const) {
      const lent = set(`day_after_lent: "${to}"`);
      expect(dayAfterLent(byHigh('serve: "on"', lent))).toBe('by_high');
      expect(dayAfterLent(byHigh('serve: "off"', lent))).toBe(to);
    }
  });

  it('follows those lines, and no other switch in the file', () => {
    // Every other switch there turned the other way moves nothing.
    const allOn = config.replaceAll(/: "off"/gu, ': "on"');
    const allOff = config.replaceAll(/: "on"/gu, ': "off"');
    expect(dayAfterLent(byHigh('serve: "off"', set('day_after_lent: "off"', allOn)))).toBe('off');
    expect(dayAfterLent(byHigh('serve: "off"', set('day_after_lent: "on"', allOff)))).toBe('on');
    expect(dayAfterLent(byHigh('serve: "on"', allOff))).toBe('by_high');
  });

  it('refuses what the pipeline refuses: a bare word, another word, no line or two', () => {
    for (const said of [
      'day_after_lent: off',
      'day_after_lent: alert_days',
      'day_after_lent: "maybe"',
      'day_after_loaned: "off"',
      'day_after_lent: "off"\n  day_after_lent: "on"',
    ]) {
      expect(() => dayAfterLent(set(said))).toThrow(/no one line day_after_lent/u);
      expect(() => dayAfterLent(set(said, off))).toThrow(/no one line day_after_lent/u);
    }
    for (const said of [
      'serve: on',
      'serve: "maybe"',
      'served: "on"',
      'serve: "on"\n    serve: "off"',
    ]) {
      expect(() => dayAfterLent(byHigh(said))).toThrow(/no one line serve/u);
    }
    expect(() => dayAfterLent('')).toThrow(/no one line/u);
  });

  describe('which states start where by the high', () => {
    const put = (key: string, value: string, from = config): string => {
      const found = from.replace(
        new RegExp(`^ {4}${key}: (?:\\[.*?\\]|["']?flat["']?|[\\d.]+)`, 'mu'),
        value === '' ? '' : `    ${key}: ${value}`,
      );
      expect(found === from && !from.includes(`    ${key}: ${value}`)).toBe(false);
      return found;
    };

    it('reads the forecast’s own lines', () => {
      expect(dayAfterHigh()).toEqual(dayAfterHigh(config));
      const ruled = put('full', '[mo, ky]', put('lower', '1.75', put('mo_ky', '0')));
      const held = (from: string): string => set('day_after_lent: "alert_days"', from);
      expect(dayAfterHigh(held(ruled))).toEqual({
        full: ['KY'],
        lower: 1.75,
        moKy: 0,
        held: true,
      });
      expect(
        dayAfterHigh(held(put('full', '[mo, nm, ky, wv]', put('mo_ky', '"flat"', ruled)))),
      ).toEqual({ full: ['KY', 'WV', 'NM'], lower: 1.75, moKy: 'flat', held: true });
      expect(
        dayAfterHigh(
          set(
            'day_after_lent: "off"',
            put('full', '[mo]', put('lower', '0.9', put('mo_ky', '0.9', ruled))),
          ),
        ),
      ).toEqual({ full: [], lower: 0.9, moKy: 0.9, held: false });
      expect(dayAfterHigh(put('lower', '3', ruled)).lower).toBe(3);
    });

    it('reads every way of writing a value that the pipeline takes', () => {
      for (const flat of ['flat', '"flat"', "'flat'"]) {
        expect(dayAfterHigh(put('mo_ky', flat)).moKy).toBe('flat');
      }
      expect(dayAfterHigh(put('mo_ky', '.9', put('lower', '.9')))).toMatchObject({
        lower: 0.9,
        moKy: 0.9,
      });
      for (const full of ['[mo,ky]', '[ mo, ky ]', '[ky , mo]']) {
        expect(dayAfterHigh(put('full', full)).full).toEqual(['KY']);
      }
    });

    it('stops the build on what the pipeline refuses', () => {
      const ruled = put('lower', '1.75', put('mo_ky', '0'));
      for (const wrong of [
        put('full', '[ky]', ruled),
        put('full', '[mo, mo]', ruled),
        put('full', '[mo, oh]', ruled),
        put('full', '', ruled),
        put('lower', '0', ruled),
        put('lower', '-1', ruled),
        put('lower', '', ruled),
        put('mo_ky', '1.76', ruled),
        put('mo_ky', '"off"', ruled),
        put('mo_ky', '', ruled),
        put('mo_ky', '0\n    mo_ky: 0', ruled),
      ]) {
        expect(() => dayAfterHigh(wrong)).toThrow(/day-after-switch/u);
      }
    });
  });
});

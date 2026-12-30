import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { coldMorningServed } from '../tools/cold-morning-switch';
import { PREDICT_CONFIG } from '../tools/days-off-switch';

describe('the cold morning switch (tools/cold-morning-switch.ts)', () => {
  const config = readFileSync(PREDICT_CONFIG, 'utf8');

  const line = (block: string): RegExp =>
    new RegExp(`(\\n${block}:\\n)( {2}serve: "(?:on|off)")`, 'u');
  const set = (morning: string, start = 'serve: "on"', from = config): string =>
    from
      .replace(line('cold_morning'), `$1  ${morning}`)
      .replace(line('cold_start'), `$1  ${start}`);

  it('reads the forecast’s own settings, wherever the switch is: turning it is one line', () => {
    expect(config).toMatch(line('cold_morning'));
    expect(config).toMatch(line('cold_start'));
    expect(coldMorningServed()).toBe(coldMorningServed(config));
  });

  it('is on only with both lines on, and follows no other switch in the file', () => {
    const others = (to: string): string =>
      config.replaceAll(/serve: "(?:on|off)"/gu, `serve: "${to}"`);
    for (const from of [config, others('on'), others('off')]) {
      expect(coldMorningServed(set('serve: "on"', 'serve: "on"', from))).toBe(true);
      expect(coldMorningServed(set('serve: "off"', 'serve: "on"', from))).toBe(false);
      expect(coldMorningServed(set('serve: "on"', 'serve: "off"', from))).toBe(false);
      expect(coldMorningServed(set('serve: "off"', 'serve: "off"', from))).toBe(false);
    }
  });

  it('refuses what the pipeline refuses: a bare word, another word, no line or two', () => {
    for (const said of ['serve: off', 'serve: "maybe"', 'served: "off"']) {
      expect(() => coldMorningServed(set(said))).toThrow(/no one line/u);
      expect(() => coldMorningServed(set('serve: "off"', said))).toThrow(/no one line/u);
    }
    expect(() => coldMorningServed(set('serve: "off"\n  serve: "on"'))).toThrow(/no one line/u);
    expect(() => coldMorningServed('')).toThrow(/no one line/u);
  });
});

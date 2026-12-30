// @vitest-environment node
/**
 * The pages' live refresh (src/pages/live.ts) as the build ships it (tools/school-pages.ts
 * liveScript): small, and with none of the panel's why. It takes single words from the panel's
 * modules, and one use of a whole object of theirs brings in every word of it.
 */
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { chanceCopy } from '../src/copy-chance';
import { liveScript } from '../tools/school-pages';
import { STAMP } from './fixtures/school-pages';

describe('the script a school’s page loads', () => {
  it('stays small, and says when the next chance shows but none of the why', async () => {
    const { code } = await liveScript(path.resolve(import.meta.dirname, '..'), {
      roots: ['https://live.example/v1/'],
      stamp: STAMP,
    });
    const says = (words: string): readonly [string, boolean] => [words, code.includes(words)];
    for (const words of [chanceCopy.waitLine, 'on winter break']) {
      expect(says(words)).toEqual([words, true]);
    }
    for (const words of [chanceCopy.fold, chanceCopy.heaviest]) {
      expect(says(words)).toEqual([words, false]);
    }
    // Bytes as sent, gzipped, and whole: about 21,900 and 63,500 on Dec 30, 2026.
    expect(gzipSync(code).length).toBeLessThanOrEqual(22_000);
    expect(Buffer.byteLength(code)).toBeLessThanOrEqual(64_000);
  }, 60_000);
});

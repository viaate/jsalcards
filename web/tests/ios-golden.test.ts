/**
 * The iPhone app's golden check (ios/tools/gen-golden.mjs --check, a step of the app's own CI) runs
 * the site's functions, taken by name from the files of web/src. A name that moves to another file
 * is undefined there, and the check then stops far from the cause. Here every name it takes must be
 * where it looks for it.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const SOURCE = readFileSync(resolve(import.meta.dirname, '../../ios/tools/gen-golden.mjs'), 'utf8');

/** Each site file the check reads, with the names it takes from it. */
const taken = new Map<string, Set<string>>();
const take = (file: string, name: string): void => {
  taken.set(file, (taken.get(file) ?? new Set()).add(name));
};
for (const [, names = '', file = ''] of SOURCE.matchAll(
  /const \{([^}]*)\} = site\['([^']+)'\];/gu,
)) {
  for (const name of names.split(',')) {
    const own = name.split(':')[0]?.trim() ?? '';
    if (own !== '') take(file, own);
  }
}
for (const [, file = '', name = ''] of SOURCE.matchAll(/site\['([^']+)'\]\.(\w+)/gu)) {
  take(file, name);
}

describe('the names the iPhone app’s golden check takes from the site', () => {
  it('are read from its source', () => {
    expect(taken.size).toBeGreaterThan(20);
    expect(taken.get('pages/render.ts')).toEqual(new Set(['SITE']));
  });

  it.each([...taken])('%s has them', async (file, names) => {
    const module = (await import(resolve(import.meta.dirname, '../src', file))) as object;
    expect(Object.keys(module)).toEqual(expect.arrayContaining([...names]));
  });

  it('SITE is the site’s own address', async () => {
    const { SITE } = await import('../src/pages/render.ts');
    expect(SITE).toBe('https://snowlightmap.com');
  });
});

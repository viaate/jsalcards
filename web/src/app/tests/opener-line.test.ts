/** The line the build puts in the page's head for a link to a school or district (tools/opener.ts). */
import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import { openerLine } from '../../../tools/opener';

const LINE = openerLine('/assets/opener-1.js', ['/assets/a.css'], []);

/** What the line asks for at `search` with `storage`: the addresses it imports. */
function run(address: string, storage: () => unknown): string[] {
  const { search, pathname } = new URL(address, 'https://snow.test');
  const asked: string[] = [];
  const code = LINE.replace(/^<script>|<\/script>$/gu, '').replace('import(', 'bring(');
  const page = {
    location: { search, toString: () => `https://snow.test${pathname}${search}` },
    get localStorage() {
      return storage();
    },
    setTimeout,
    bring: (url: string): Promise<unknown> => {
      asked.push(url);
      return Promise.reject(new TypeError('off'));
    },
    snowlightOpener: undefined as Promise<unknown> | undefined,
  };
  // Run as the page's head runs it.
  runInNewContext(code, page);
  // The page's first script waits for it, and never on a failure.
  expect(page.snowlightOpener !== undefined).toBe(asked.length > 0);
  return asked;
}

describe('the opener’s line', () => {
  it('asks for the opener for a school, a district, or a pinned school, and else for nothing', () => {
    const none = (): unknown => ({});
    expect(run('?school=201164001574', none)).toEqual(['/assets/opener-1.js']);
    expect(run('?x=1&district=2011640', none)).toEqual(['/assets/opener-1.js']);
    // Their own pages too, which the worker answers with this page where there is no network.
    for (const page of ['schools/ks/wrenwood-201164001574/', 'districts/ks/wrenwood-2011640/'])
      expect(run(`/${page}`, none)).toEqual(['/assets/opener-1.js']);
    expect(run('', () => ({ 'snowlight:pin': '{}' }))).toEqual(['/assets/opener-1.js']);
    for (const search of ['', '?zip=66206', '?at=39,-94,12', '?myschool=1']) {
      expect(run(search, none)).toEqual([]);
      // A pinned school opens by itself at the bare address alone: no other visit waits for it.
      if (search !== '') expect(run(search, () => ({ 'snowlight:pin': '{}' }))).toEqual([]);
    }
  });

  it('leaves the page to open as it did where the browser keeps no storage', () => {
    const refused = (): unknown => {
      throw new DOMException('refused', 'SecurityError');
    };
    expect(run('', refused)).toEqual([]);
    expect(run('?school=201164001574', refused)).toHaveLength(1);
  });
});

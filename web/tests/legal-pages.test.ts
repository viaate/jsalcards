import { describe, expect, it } from 'vitest';

import { legalCopy } from '../src/copy-legal';
import { LEGAL_PAGES, legalPageHtml, legalPages } from '../tools/legal-pages';

describe('privacy.html and terms.html without the waitlist (tools/legal-pages.ts)', () => {
  it("sends each to the map's own page for it, under the base path, with a link to tap", () => {
    for (const name of LEGAL_PAGES) {
      const html = legalPageHtml(name, '/');
      expect(html).toContain(`<meta http-equiv="refresh" content="0; url=/?${name}" />`);
      expect(html).toContain(`<a href="/?${name}">${legalCopy.pages[name].title}</a>`);
      expect(html).toContain(`<title>${legalCopy.pages[name].title} | Snowlight</title>`);
      expect(legalPageHtml(name, '/preview/')).toContain(`url=/preview/?${name}`);
      expect(html).not.toMatch(/<script/u);
    }
  });

  it('writes both pages only in a build without the waitlist', () => {
    const emitted = (on: boolean): string[] => {
      const files: string[] = [];
      const plugin = legalPages(on);
      const hook = plugin.generateBundle as unknown as (this: unknown) => void;
      hook.call({ emitFile: (file: { fileName: string }) => files.push(file.fileName) });
      return files;
    };
    expect(emitted(true)).toEqual(['privacy.html', 'terms.html']);
    expect(emitted(false)).toEqual([]);
  });
});

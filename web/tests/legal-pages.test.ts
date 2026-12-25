import { describe, expect, it } from 'vitest';

import { LEGAL_PAGES, SHORT_TITLES, legalPageHtml, legalPages } from '../tools/legal-pages';

describe('privacy.html, terms.html and support.html without the waitlist (tools/legal-pages.ts)', () => {
  it("sends each to the map's own page for it, under the base path, with a link to tap", () => {
    for (const name of LEGAL_PAGES) {
      const html = legalPageHtml(name, '/');
      expect(html).toContain(`<meta http-equiv="refresh" content="0; url=/?${name}" />`);
      expect(html).toContain(`<a href="/?${name}">${SHORT_TITLES[name]}</a>`);
      expect(html).toContain(`<title>${SHORT_TITLES[name]} | Snowlight</title>`);
      expect(legalPageHtml(name, '/preview/')).toContain(`url=/preview/?${name}`);
      expect(html).not.toMatch(/<script/u);
    }
  });

  it('writes the pages only in a build without the waitlist', () => {
    const emitted = (on: boolean): string[] => {
      const files: string[] = [];
      const plugin = legalPages(on);
      const hook = plugin.generateBundle as unknown as (this: unknown) => void;
      hook.call({ emitFile: (file: { fileName: string }) => files.push(file.fileName) });
      return files;
    };
    expect(emitted(true)).toEqual(['privacy.html', 'terms.html', 'support.html']);
    expect(emitted(false)).toEqual([]);
  });
});

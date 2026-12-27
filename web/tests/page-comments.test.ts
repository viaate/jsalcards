import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import indexHtml from '../index.html?raw';
import { dropComments, joinLines, leanScript } from '../tools/page-comments.ts';

/** The map's built page without what is there for its readers alone (tools/page-comments.ts). */
describe('the page without its comments', () => {
  it('drops every explaining comment of index.html and keeps its markers', () => {
    const out = dropComments(indexHtml);
    const markers = indexHtml.match(/<!-- [\w-]+(?::[\w-]+)* -->/gu) ?? [];
    expect(markers).toContain('<!-- geo:still:start -->');
    expect(out.match(/<!--[\s\S]*?-->/gu) ?? []).toEqual(markers);
    expect(out.length).toBeLessThan(indexHtml.length);
  });

  it("drops a classic script's comments and space, and nothing of any other script", () => {
    expect(dropComments('<script>\n  // why\n  var a = 1; // not kept\n</script>')).toBe(
      '<script>var a=1;</script>',
    );
    expect(dropComments('<script data-x="1">\n// why\nrun();\n</script>')).toBe(
      '<script data-x="1">run();</script>',
    );
    expect(dropComments('<script type="application/ld+json">\n{ "a": 1 }\n</script>')).toBe(
      '<script type="application/ld+json">{"a":1}</script>',
    );
    for (const kept of [
      '<script type="module">\n  // why\n</script>',
      '<script type="application/json">\n// not code\n</script>',
      '<script src="/a.js">\n// why\n</script>',
    ]) {
      expect(dropComments(kept)).toBe(kept);
    }
  });

  it('keeps what a string says, never ends the element early, and leaves code it cannot read as it is', () => {
    const text = (code: string): unknown => runInNewContext(`${leanScript(code)};a`, {});
    expect(text('\nvar a = `\n// text\n`;\n')).toBe('\n// text\n');
    expect(text("\nvar a = 'x\\\n// text';\n")).toBe('x// text');
    const ends = "\nvar a = '<' + '/script>';\n";
    expect(text(ends)).toBe('</script>');
    expect(leanScript(ends)).not.toContain('</script');
    for (const code of ['\n  var = ;\n', '\n']) {
      expect(leanScript(code)).toBe(code);
    }
  });

  it('keeps every name index.html’s scripts give the page or read from it, in syntax of 2019', () => {
    const code = (html: string): string =>
      [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gu)].map((m) => m[1] ?? '').join('\n');
    const lean = code(dropComments(indexHtml));
    const source = code(indexHtml).replace(/^[ \t]*\/\/[^\n]*\n/gmu, '');
    const names = [...new Set(source.match(/\bsnowlight[A-Z]\w*|\bsnowlight:\w+/gu))];
    expect(names.length).toBeGreaterThan(5);
    for (const name of names) expect(lean).toContain(name);
    expect(lean).not.toMatch(/\?\?=|\|\|=|&&=|\?\.[a-z([]/u);
  });

  it('writes a line’s end and indent as one space, but where the lines are kept', () => {
    expect(joinLines('<ul\n    class="a"\n  >\n    <li>One</li>\n  </ul>\n')).toBe(
      '<ul class="a" > <li>One</li> </ul> ',
    );
    for (const kept of [
      '<style>\n  a {\n  }\n</style>',
      '<script>\nrun()\nrun()\n</script>',
      '<pre>\n a\n b</pre>',
    ]) {
      expect(joinLines(`<p>\n${kept}\n</p>`)).toBe(`<p> ${kept} </p>`);
    }
  });
});

import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import indexHtml from '../index.html?raw';
import { ANSWER_MARK } from '../tools/front-answer.ts';
import { leanLines } from '../tools/lean-lines.ts';
import {
  dropComments,
  joinLines,
  leanBody,
  leanScript,
  leanStyle,
} from '../tools/page-comments.ts';

/** The map's built page without what is there for its readers alone (tools/page-comments.ts). */
describe('the page without its comments', () => {
  it('drops every comment of index.html but those a later step puts something in place of', () => {
    const out = dropComments(indexHtml);
    // Around a part of the page: for the scripts that read index.html itself.
    expect(indexHtml).toContain('<!-- geo:still:start -->');
    const filled = indexHtml.match(/<!-- [\w-]+ -->/gu) ?? [];
    expect(filled).toContain(ANSWER_MARK);
    expect(out.match(/<!--[\s\S]*?-->/gu) ?? []).toEqual(filled);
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

/** Every step a path draws, whichever way it goes, in order of their ends: what a stroke shows. */
function drawn(d: string): string[] {
  const steps: string[] = [];
  let [x, y] = [0, 0];
  for (const [, letter = '', rest = ''] of d.matchAll(/([MmlL])([^MmlL]*)/gu)) {
    const numbers = (rest.match(/-?\d+/gu) ?? []).map(Number);
    for (let i = 0; i < numbers.length; i += 2) {
      const from = `${String(x)},${String(y)}`;
      const [dx = 0, dy = 0] = numbers.slice(i, i + 2);
      if (letter === 'M' && i === 0) [x, y] = [dx, dy];
      else [x, y] = [x + dx, y + dy];
      // The first pair of an "m" moves; every other pair draws.
      if (letter === 'l' || i > 0) steps.push([from, `${String(x)},${String(y)}`].sort().join(' '));
    }
  }
  return steps.sort();
}

describe('the still’s state lines in fewer characters (tools/lean-lines.ts)', () => {
  it('draws every line the page has, and no other', () => {
    const d = /class="still-state"\s+d="([^"]+)"/u.exec(indexHtml)?.[1] ?? '';
    expect(drawn(d).length).toBeGreaterThan(200);
    const lean = leanLines(d);
    expect(drawn(lean)).toEqual(drawn(d));
    expect(lean.length).toBeLessThan(d.length);
  });

  it('joins lines that meet, turned round where that helps, and leaves any other path alone', () => {
    const d = 'M10 10l5 0 0 5M30 30l-15-15M100 100l-1 1';
    expect(drawn(leanLines(d))).toEqual(drawn(d));
    expect(leanLines(d).match(/m/gu)).toHaveLength(2);
    for (const other of ['M1 2l3 4z', 'M1 2c1 2 3 4 5 6', 'M1.5 2l3 4', 'M1 2l3 4 5', '']) {
      expect(leanLines(other)).toBe(other);
    }
  });
});

describe('the body and the style with nothing in them that says nothing', () => {
  it('reads as the same page: each element, its attributes and its words', () => {
    // The still's lines, which leanLines writes anew, are the test above's.
    const page = joinLines(dropComments(indexHtml)).replace(
      /(class="still-state" d=")[^"]+/u,
      '$1',
    );
    const lean = leanBody(page);
    expect(lean.length).toBeLessThan(page.length);
    expect(lean.slice(0, lean.indexOf('<body'))).toBe(page.slice(0, page.indexOf('<body')));
    // But for the spaces at a paragraph's edges, which nothing shows.
    const parsed = (html: string): string => {
      const { documentElement: root } = new DOMParser().parseFromString(html, 'text/html');
      for (const p of root.querySelectorAll('p')) p.innerHTML = p.innerHTML.trim();
      return root.outerHTML;
    };
    expect(parsed(lean)).toBe(parsed(page));
  });

  it('keeps a value that needs its quotes, a shape that closes itself, and a script as it is', () => {
    const at = (html: string): string => leanBody(`<body>${html}</body>`);
    expect(at('<p class="a b" id="c" >x</p>')).toBe('<body><p class="a b" id=c>x</p></body>');
    expect(at('<p> x <a href="/">y</a > </p> <p>z</p>')).toBe(
      '<body><p>x <a href=/>y</a></p> <p>z</p></body>',
    );
    expect(at('<use href="#still-land"/>')).toBe('<body><use href=#still-land /></body>');
    const script = '<script>var a = \'<p class="b">\';</script>';
    expect(at(script)).toBe(`<body>${script}</body>`);
    expect(leanBody('<p class="b">')).toBe('<p class="b">');
  });

  it('drops the two properties nothing reads, and keeps them where something does', () => {
    const both = ':root{--lightningcss-light: ;--lightningcss-dark:initial;color:red}';
    expect(leanStyle(both)).toBe(':root{color:red}');
    const used = `${both}a{color:var(--lightningcss-light,#fff)}`;
    expect(leanStyle(used)).toBe(used);
  });
});

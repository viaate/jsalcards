/**
 * Puts the opener (src/app/opener.ts) into the build: a chunk of its own, and in
 * index.html's head the one line that asks for it, only for an address that names a school or a
 * district, or, for a bare one, on a device that keeps a pinned school. Any other visit asks for nothing more than
 * it did. The line reads a school's or a district's own page as such an address too: the worker
 * answers one with this page where there is no network (src/pwa/config.ts), and the page itself
 * runs the very same line, with the opener's code beside it (tools/page-takeover.ts).
 *
 * The line hands the opener the panels' style sheets, which the bundler names only once the chunks
 * are written, too late for a list inside one. A build with the waitlist gets none of this.
 */
import path from 'node:path';

import type { Plugin } from 'vite';

const OPENER = 'src/app/opener.ts';
/** The panel each kind of link shows its answer in. */
const PANELS = {
  school: 'src/ui/DetailPanel.svelte',
  district: 'src/ui/district-host.ts',
} as const;

/** A chunk as the page's transform sees it, as far as this reads it. */
interface Built {
  readonly type: string;
  readonly fileName: string;
  readonly facadeModuleId?: string | null;
  readonly moduleIds?: readonly string[];
  readonly imports?: readonly string[];
  readonly viteMetadata?: { readonly importedCss?: ReadonlySet<string> };
}

/** The style sheets of the chunk that holds `module`, and of every chunk it imports. */
function sheetsOf(chunks: readonly Built[], module: string): string[] {
  const start = chunks.find((chunk) => chunk.moduleIds?.includes(module) === true);
  if (start === undefined) throw new Error(`snowlight:opener: no chunk holds ${module}`);
  const reached = [start];
  for (const chunk of reached) {
    for (const name of chunk.imports ?? []) {
      const next = chunks.find((each) => each.fileName === name);
      if (next !== undefined && !reached.includes(next)) reached.push(next);
    }
  }
  return [...new Set(reached.flatMap((chunk) => [...(chunk.viteMetadata?.importedCss ?? [])]))];
}

/**
 * The line for the page's head: `opener` and the sheets as the site serves them. The page's first
 * script waits for what it keeps (main.ts), a second at most, so the opener comes first from a warm
 * cache too. A district's panel holds a school's, and `district` names the sheets it has besides:
 * the line names each once, as every visit downloads it.
 */
export function openerLine(
  opener: string,
  school: readonly string[],
  district: readonly string[],
): string {
  // A browser that keeps no storage (reading it throws) opens a bare address as it did.
  return (
    `<script>try{(/[?&/](school|district)s?[=/]/.test(location)||!location.search[1]&&localStorage['snowlight:pin'])` +
    `&&(snowlightOpener=Promise.race([import(${JSON.stringify(opener)})` +
    `.then(o=>o.start(${JSON.stringify(school)},${JSON.stringify(district)})),new Promise(r=>setTimeout(r,1e3))])` +
    `.catch(()=>0))}catch{}</script>`
  );
}

/** The plugin; `on` is false in a build that shows the waitlist. */
export function opener(on: boolean): Plugin {
  let root = '';
  let base = '/';
  let building = false;
  return {
    name: 'snowlight:opener',
    configResolved(config) {
      root = config.root;
      base = config.base;
      // The site's own build alone: one made from a part of the source has no page.
      building = config.command === 'build' && config.build.rolldownOptions.input === undefined;
    },
    buildStart() {
      if (!on || !building) return;
      this.emitFile({
        type: 'chunk',
        id: path.join(root, OPENER),
        name: 'opener',
        preserveSignature: 'strict',
      });
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, context) {
        if (!on || context.path !== '/index.html' || context.bundle === undefined) return html;
        const chunks = (Object.values(context.bundle) as unknown as Built[]).filter(
          (output) => output.type === 'chunk',
        );
        const own = chunks.find((chunk) => chunk.facadeModuleId === path.join(root, OPENER));
        if (own === undefined) throw new Error('snowlight:opener: its chunk was not built');
        // Another file would be asked for only once this one has come, a round trip later.
        const shared = own.imports ?? [];
        if (shared.length > 0) {
          throw new Error(`snowlight:opener: it shares code with ${shared.join(', ')}`);
        }
        const file = own.fileName;
        const sheets = (module: string): string[] =>
          sheetsOf(chunks, path.join(root, module)).map((name) => `${base}${name}`);
        const school = sheets(PANELS.school);
        const district = sheets(PANELS.district);
        const extra = district.filter((sheet) => !school.includes(sheet));
        if (extra.length + school.length !== district.length) {
          throw new Error('snowlight:opener: a district’s panel no longer holds a school’s');
        }
        const line = openerLine(`${base}${file}`, school, extra);
        // Before the page's styles: as early as at the top of the head, and packed smaller there.
        const at = html.indexOf('<style>');
        if (at < 0) throw new Error('snowlight:opener: index.html has no styles');
        return `${html.slice(0, at)}${line}${html.slice(at)}`;
      },
    },
  };
}

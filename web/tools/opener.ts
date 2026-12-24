/**
 * Puts the opener (src/app/opener.ts) into the build: a chunk of its own, and at the top of
 * index.html's head the one line that asks for it, only for an address that names a school or a
 * district, or on a device that keeps a pinned school. Any other visit asks for nothing more than
 * it did.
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

/** The line for the page's head: `opener` and the sheets as the site serves them. */
export function openerLine(
  opener: string,
  sheets: { readonly school: readonly string[]; readonly district: readonly string[] },
): string {
  // A browser that keeps no storage (reading it throws) opens a bare address as it did.
  return (
    `<script>try{(/[?&](school|district)=/.test(location.search)||localStorage['snowlight:pin'])` +
    `&&import(${JSON.stringify(opener)}).then(o=>o.start(${JSON.stringify(sheets)}),()=>0)}` +
    `catch(e){}</script>`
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
        const line = openerLine(`${base}${file}`, {
          school: sheets(PANELS.school),
          district: sheets(PANELS.district),
        });
        const at = /<meta charset="[^"]*"\s*\/?>/iu.exec(html);
        if (at === null) throw new Error('snowlight:opener: index.html names no charset');
        const end = at.index + at[0].length;
        return `${html.slice(0, end)}${line}${html.slice(end)}`;
      },
    },
  };
}

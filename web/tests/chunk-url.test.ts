import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  COPY_FORMAT_URL_MODULE,
  FILES_MODULE_PREFIX,
  LATE_MODULES,
  MAPLIBRE_URL_MODULE,
  URL_STORE_URL_MODULE,
  chunkFiles,
  copyFormatUrl,
  maplibreUrl,
  preloadsFor,
  urlStoreUrl,
} from '../tools/chunk-url';

type Hook = (...args: unknown[]) => unknown;

/** The plugin as the bundler drives it: resolved config, then its hooks by name. */
function plugin(command: 'build' | 'serve', made = maplibreUrl(), module = MAPLIBRE_URL_MODULE) {
  const hook = (name: keyof typeof made): Hook => {
    const value = made[name] as unknown;
    if (typeof value !== 'function') throw new Error(`no ${name} hook`);
    return (...args) => (value as Hook).apply({}, args);
  };
  hook('configResolved')({ root: '/site', command });
  const id = hook('resolveId')(module);
  return { id: id as string, load: hook('load'), renderChunk: hook('renderChunk') };
}

const PAGE = path.join('/site', 'src/map/basemap/maplibre.ts');

describe('the URL of MapLibre’s page module', () => {
  it('is the chunk built from it, relative to the chunk asking, as the bundler names it', () => {
    const { id, load, renderChunk } = plugin('build');
    const code = load(id) as string;
    const rendered = renderChunk(
      `const a = 1;\n${code}`,
      { fileName: 'assets/index-!~{001}~.js' },
      {},
      {
        chunks: {
          'assets/index-!~{001}~.js': { fileName: 'assets/index-!~{001}~.js' },
          'assets/maplibre-!~{002}~.js': {
            fileName: 'assets/maplibre-!~{002}~.js',
            facadeModuleId: PAGE,
          },
        },
      },
    ) as { code: string };
    expect(rendered.code).toContain('const chunk = "./maplibre-!~{002}~.js";');
    expect(rendered.code).not.toContain('__SNOWLIGHT');
  });

  it('leaves every other chunk as it is, and fails a build with no chunk of it', () => {
    const { id, load, renderChunk } = plugin('build');
    expect(renderChunk('const a = 1;', { fileName: 'assets/a.js' }, {}, { chunks: {} })).toBe(null);
    expect(() =>
      renderChunk(load(id), { fileName: 'assets/index.js' }, {}, { chunks: {} }),
    ).toThrow(/no chunk is built from src\/map\/basemap\/maplibre\.ts/);
  });

  it('is the source file’s own path on the dev server', () => {
    const { id, load } = plugin('serve');
    expect(load(id)).toContain('"src/map/basemap/maplibre.ts"');
    expect(load('something else')).toBe(null);
  });
});

describe('the URL of the address store', () => {
  const STORE = path.join('/site', 'src/state/url-store.ts');

  it('is the chunk built from it, and only its own marker is replaced', () => {
    const { id, load, renderChunk } = plugin('build', urlStoreUrl(), URL_STORE_URL_MODULE);
    const maplibre = plugin('build');
    const code = `${load(id) as string}${maplibre.load(maplibre.id) as string}`;
    const rendered = renderChunk(
      code,
      { fileName: 'assets/index-!~{001}~.js' },
      {},
      {
        chunks: {
          'assets/index-!~{001}~.js': { fileName: 'assets/index-!~{001}~.js' },
          'assets/url-store-!~{003}~.js': {
            fileName: 'assets/url-store-!~{003}~.js',
            facadeModuleId: STORE,
          },
        },
      },
    ) as { code: string };
    expect(rendered.code).toContain('const chunk = "./url-store-!~{003}~.js";');
    expect(rendered.code).toContain('const chunk = "__SNOWLIGHT_MAPLIBRE_CHUNK__";');
  });

  it('is the source file’s own path on the dev server', () => {
    const { id, load } = plugin('serve', urlStoreUrl(), URL_STORE_URL_MODULE);
    expect(load(id)).toContain('"src/state/url-store.ts"');
    expect(plugin('serve', urlStoreUrl(), MAPLIBRE_URL_MODULE).id).toBe(null);
  });
});

describe('the URL of the formatters', () => {
  it('is the chunk they are shared in, when no chunk is built from them alone', () => {
    const { id, load, renderChunk } = plugin('build', copyFormatUrl(), COPY_FORMAT_URL_MODULE);
    const rendered = renderChunk(
      load(id),
      { fileName: 'assets/index-!~{001}~.js' },
      {},
      {
        chunks: {
          'assets/index-!~{001}~.js': {
            fileName: 'assets/index-!~{001}~.js',
            facadeModuleId: path.join('/site', 'src/main.ts'),
            moduleIds: [path.join('/site', 'src/main.ts'), path.join('/site', 'src/copy.ts')],
          },
          'assets/copy-format-!~{004}~.js': {
            fileName: 'assets/copy-format-!~{004}~.js',
            facadeModuleId: null,
            moduleIds: [path.join('/site', 'src/copy-format.ts')],
          },
        },
      },
    ) as { code: string };
    expect(rendered.code).toContain('const chunk = "./copy-format-!~{004}~.js";');
  });
});

describe('the files of a module the page loads when first needed', () => {
  const PANEL = path.join('/site', 'src/ui/DetailPanel.svelte');
  /** chunkFiles' plugin as the bundler drives it, with its generateBundle too. */
  function files(command: 'build' | 'serve', after: readonly string[] = [], preloads = true) {
    const made = chunkFiles('detail-panel', 'src/ui/DetailPanel.svelte', after, preloads);
    const hook = (name: keyof typeof made): Hook => {
      const value = made[name] as unknown;
      if (typeof value !== 'function') throw new Error(`no ${name} hook`);
      return (...args) => (value as Hook).apply({}, args);
    };
    hook('configResolved')({ root: '/site', command });
    const id = hook('resolveId')(`${FILES_MODULE_PREFIX}detail-panel`) as string;
    return {
      id,
      load: hook('load'),
      renderChunk: hook('renderChunk'),
      buildStart: hook('buildStart'),
      generateBundle: hook('generateBundle'),
    };
  }
  const chunks = {
    'assets/index-!~{001}~.js': {
      fileName: 'assets/index-!~{001}~.js',
      isEntry: true,
      imports: [],
    },
    'assets/boot-!~{002}~.js': {
      fileName: 'assets/boot-!~{002}~.js',
      imports: ['assets/index-!~{001}~.js', 'assets/shared-!~{003}~.js'],
    },
    'assets/shared-!~{003}~.js': {
      fileName: 'assets/shared-!~{003}~.js',
      imports: ['assets/index-!~{001}~.js'],
    },
    'assets/DetailPanel-!~{004}~.js': {
      fileName: 'assets/DetailPanel-!~{004}~.js',
      facadeModuleId: PANEL,
      imports: [
        'assets/index-!~{001}~.js',
        'assets/shared-!~{003}~.js',
        'assets/PanelShell-!~{005}~.js',
      ],
    },
    'assets/PanelShell-!~{005}~.js': {
      fileName: 'assets/PanelShell-!~{005}~.js',
      imports: ['assets/index-!~{001}~.js', 'assets/themes/sheet-!~{006}~.js'],
    },
    'assets/themes/sheet-!~{006}~.js': {
      fileName: 'assets/themes/sheet-!~{006}~.js',
      imports: [],
    },
  };

  it('are its chunk and the chunks it imports, but for those the chunk asking has, and the entry', () => {
    const { id, load, renderChunk } = files('build');
    const rendered = renderChunk(
      load(id),
      { fileName: 'assets/boot-!~{002}~.js' },
      {},
      { chunks },
    ) as { code: string };
    expect(rendered.code).toContain(
      'const files = "DetailPanel-!~{004}~.js PanelShell-!~{005}~.js themes/sheet-!~{006}~.js";',
    );
    expect(rendered.code).toContain('new URL(file, import.meta.url).href');
    expect(rendered.code).not.toContain('__SNOWLIGHT');
  });

  it('leave out the chunks of the modules the page imports first, and what they import', () => {
    const shell = path.join('/site', 'src/ui/PanelShell.svelte');
    const withShell = {
      ...chunks,
      'assets/PanelShell-!~{005}~.js': {
        ...chunks['assets/PanelShell-!~{005}~.js'],
        facadeModuleId: shell,
      },
    };
    const { id, load, renderChunk } = files('build', ['src/ui/PanelShell.svelte']);
    const rendered = renderChunk(
      load(id),
      { fileName: 'assets/boot-!~{002}~.js' },
      {},
      { chunks: withShell },
    ) as { code: string };
    expect(rendered.code).toContain('const files = "DetailPanel-!~{004}~.js";');
    // A module named first that no chunk is built from is a mistake in the list.
    const named = files('build', ['src/ui/Nowhere.svelte']);
    expect(() =>
      named.renderChunk(
        named.load(named.id),
        { fileName: 'assets/boot-!~{002}~.js' },
        {},
        { chunks },
      ),
    ).toThrow(/no chunk is built from src\/ui\/Nowhere\.svelte/);
  });

  it('are none on the dev server, and a build with no chunk of the module fails', () => {
    expect(files('serve').load(files('serve').id)).toBe('export default [];\n');
    const { id, load, renderChunk } = files('build');
    expect(() => renderChunk(load(id), { fileName: 'assets/boot.js' }, {}, { chunks: {} })).toThrow(
      /no chunk is built from src\/ui\/DetailPanel\.svelte/,
    );
  });

  it('keep their module preloads though the page has fetched them, unless their module says not to', () => {
    const deps = ['assets/PanelShell-abcdefg.js', 'assets/DetailPanel-abcdefg.css'];
    const bundle = {
      'assets/DetailPanel-abcdefg.js': {
        type: 'chunk',
        fileName: 'assets/DetailPanel-abcdefg.js',
        facadeModuleId: PANEL,
      },
      'assets/DetailPanel-abcdefg.css': {
        type: 'asset',
        fileName: 'assets/DetailPanel-abcdefg.css',
      },
    };
    // A panel's code: its import asks for every chunk at once, not one level of imports a turn.
    const panel = files('build');
    panel.buildStart();
    panel.generateBundle({}, bundle);
    expect(preloadsFor('assets/DetailPanel-abcdefg.js', deps)).toEqual(deps);
    // A module that says not to (the app's own code): none; other chunks keep theirs.
    const bare = files('build', [], false);
    bare.buildStart();
    bare.generateBundle({}, bundle);
    expect(preloadsFor('assets/DetailPanel-abcdefg.js', deps)).toEqual([]);
    expect(preloadsFor('assets/menu-abcdefg.js', deps)).toEqual(deps);
    // A new build starts from none.
    bare.buildStart();
    expect(preloadsFor('assets/DetailPanel-abcdefg.js', deps)).toEqual(deps);
  });

  it('are imported with their module preloads but for the app’s own code, which the first script imports', () => {
    const without = Object.entries(LATE_MODULES)
      .filter(([, module]) => typeof module !== 'string' && module.preloads === false)
      .map(([name]) => name);
    expect(without).toEqual(['boot']);
  });
});

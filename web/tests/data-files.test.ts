import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { Plugin } from 'vite';

import {
  FILES_LIST,
  clashingFiles,
  dataFiles,
  dataFilesModule,
  listDataFiles,
  listedDataFiles,
  removeUnpublished,
} from '../tools/data-files';

let folder = '';

afterEach(() => {
  if (folder !== '') rmSync(folder, { recursive: true, force: true });
  folder = '';
});

describe('the data files a build ships', () => {
  it('are every staged file, by its path under data/, without the pipeline’s own records', () => {
    folder = mkdtempSync(path.join(tmpdir(), 'snowlight-data-files-'));
    mkdirSync(path.join(folder, 'schools'));
    mkdirSync(path.join(folder, 'live'));
    for (const file of [
      'schools/meta.json',
      'schools/points.bin',
      'schools/manifest.internal.json',
      'live/closings.json',
      'search-index.bin',
      '.DS_Store',
    ]) {
      writeFileSync(path.join(folder, file), '');
    }
    expect(listDataFiles(folder)).toEqual([
      'live/closings.json',
      'schools/meta.json',
      'schools/points.bin',
      'search-index.bin',
    ]);
  });

  it('are listed for the page by name, all but the detail and area shards, which their indexes name', () => {
    expect(
      listedDataFiles([
        'live/closings.json',
        'schools/areas/0.0123456789.json',
        'schools/areas/index.1234512345.json',
        'schools/details/0.0123456789.json',
        'schools/details/461.abcdefabcd.json',
        'schools/details/index.9876543210.json',
        'schools/meta.b5c6259854.json',
      ]),
    ).toEqual([
      'live/closings.json',
      'schools/areas/index.1234512345.json',
      'schools/details/index.9876543210.json',
      'schools/meta.b5c6259854.json',
    ]);
  });

  it('leave the pipeline’s own records and hidden files out of the build', () => {
    folder = mkdtempSync(path.join(tmpdir(), 'snowlight-data-files-'));
    mkdirSync(path.join(folder, 'schools'));
    mkdirSync(path.join(folder, '.cache'));
    for (const file of [
      'schools/meta.json',
      'schools/manifest.internal.json',
      '.cache/points.bin',
      '.gitkeep',
      'search-index.bin',
    ]) {
      writeFileSync(path.join(folder, file), '');
    }
    expect(listDataFiles(folder, false)).toEqual([
      '.cache/points.bin',
      '.gitkeep',
      'schools/manifest.internal.json',
    ]);
    expect(removeUnpublished(folder)).toEqual([
      '.cache/points.bin',
      '.gitkeep',
      'schools/manifest.internal.json',
    ]);
    expect(existsSync(path.join(folder, '.cache'))).toBe(false);
    expect(listDataFiles(folder, false)).toEqual([]);
    expect(listDataFiles(folder)).toEqual(['schools/meta.json', 'search-index.bin']);
  });

  it('are none when nothing is staged', () => {
    expect(listDataFiles(path.join(tmpdir(), 'snowlight-no-such-folder'))).toEqual([]);
    expect(dataFilesModule([])).toBe('export const DATA_FILES = Object.freeze([]);\n');
  });

  it('fail the build when a file is staged twice under different hashes', () => {
    expect(
      clashingFiles([
        'schools/meta.0123456789.json',
        'schools/meta.9876543210.json',
        'schools/points.0123456789.bin',
        'live/closings.json',
      ]),
    ).toEqual(['schools/meta.json: schools/meta.0123456789.json, schools/meta.9876543210.json']);
    expect(clashingFiles(['schools/meta.0123456789.json', 'schools/points.bin'])).toEqual([]);
  });
});

/** The plugin's hooks as Vite calls them for a build rooted at `root`, with its variables. */
function build(root: string, ship: boolean, env?: Record<string, string>) {
  const plugin: Plugin = dataFiles('data/', { ship });
  const call = (hook: unknown, ...args: unknown[]): unknown =>
    (hook as (...rest: unknown[]) => unknown).call(
      {
        error: (message: string) => {
          throw new Error(message);
        },
      },
      ...args,
    );
  call(plugin.configResolved, {
    publicDir: path.join(root, 'public'),
    root,
    base: '/',
    build: { outDir: 'dist', copyPublicDir: true },
    ...(env === undefined ? {} : { env }),
  });
  return {
    module: () => call(plugin.load, '\0virtual:snowlight/data-files') as string,
    write: () => call(plugin.writeBundle),
  };
}

describe('a build that ships no data', () => {
  it('lists nothing and leaves data/ out, whatever is staged', () => {
    folder = mkdtempSync(path.join(tmpdir(), 'snowlight-data-files-'));
    for (const dir of ['public/data/schools', 'dist/data/schools']) {
      mkdirSync(path.join(folder, dir), { recursive: true });
      writeFileSync(path.join(folder, dir, 'meta.0123456789.json'), '{}');
    }
    const without = build(folder, false);
    expect(without.module()).toBe(dataFilesModule([]));
    without.write();
    expect(existsSync(path.join(folder, 'dist/data'))).toBe(false);

    mkdirSync(path.join(folder, 'dist/data/schools'), { recursive: true });
    const shipped = build(folder, true);
    expect(shipped.module()).toBe(dataFilesModule(['schools/meta.0123456789.json']));
  });

  it('refuses two copies of a file', () => {
    folder = mkdtempSync(path.join(tmpdir(), 'snowlight-data-files-'));
    mkdirSync(path.join(folder, 'public/data'), { recursive: true });
    writeFileSync(path.join(folder, 'public/data/search-index.0123456789.bin'), '');
    writeFileSync(path.join(folder, 'public/data/search-index.abcdefabcd.bin'), '');
    expect(() => build(folder, true).module()).toThrow(/more than one copy/);
  });
});

describe('the list a build writes for the iPhone app', () => {
  /** Made up for these tests, in meta.json's shape. */
  const META = {
    schema_version: 1,
    generated_on: '2026-10-13',
    count: 2,
    districts: { ids: ['0100005'], names: ['Synthetic District'] },
  };
  const ROOT = 'https://live.snow.test/v1/';
  const SECOND = 'https://status.snow.test/api/live/v1/';
  const STAGED: Record<string, string> = {
    'schools/areas/0.0123456789.json': '{}',
    'schools/areas/index.1234512345.json': '{}',
    'schools/details/0.0123456789.json': '{}',
    'schools/details/index.9876543210.json': '{}',
    'schools/edition.json': '{}',
    'schools/manifest.internal.json': '{}',
    'schools/meta.b5c6259854.json': JSON.stringify(META),
    'schools/points.abcdefabcd.bin': 'points',
    'schools/schools.0a0a0a0a0a.pmtiles': 'tiles',
    'search-index.0b0b0b0b0b.bin': 'index',
  };

  /** A web root with `files` staged, and Vite's copy of them in the build. */
  function staged(files: Record<string, string>): string {
    folder = mkdtempSync(path.join(tmpdir(), 'snowlight-data-files-'));
    for (const data of ['public/data', 'dist/data']) {
      for (const [file, text] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(folder, data, file)), { recursive: true });
        writeFileSync(path.join(folder, data, file), text);
      }
    }
    return folder;
  }

  const listFile = (root: string): string => path.join(root, 'dist/data', FILES_LIST);
  const written = (root: string): unknown => JSON.parse(readFileSync(listFile(root), 'utf8'));

  it('gives each file’s published name by its plain one, the directory and the live roots', () => {
    const root = staged(STAGED);
    const made = build(root, true, {
      VITE_SNOWLIGHT_LIVE_ROOT: ROOT,
      VITE_SNOWLIGHT_LIVE_FALLBACK: SECOND,
    });
    const page = made.module();
    made.write();
    expect(FILES_LIST).toBe('files.json');
    expect(written(root)).toEqual({
      schema_version: 1,
      directory: { generated_on: '2026-10-13', schools: 2, districts: 1 },
      files: {
        'schools/areas/index.json': 'schools/areas/index.1234512345.json',
        'schools/details/index.json': 'schools/details/index.9876543210.json',
        'schools/edition.json': 'schools/edition.json',
        'schools/meta.json': 'schools/meta.b5c6259854.json',
        'schools/points.bin': 'schools/points.abcdefabcd.bin',
        'schools/schools.pmtiles': 'schools/schools.0a0a0a0a0a.pmtiles',
        'search-index.bin': 'search-index.0b0b0b0b0b.bin',
      },
      live: { root: ROOT, fallback: SECOND },
    });
    // The same files the page is told of, each of them in the build; the page is told of no list.
    const { files } = written(root) as { files: Record<string, string> };
    expect(page).toBe(dataFilesModule(Object.values(files)));
    for (const file of Object.values(files)) {
      expect([file, existsSync(path.join(root, 'dist/data', file))]).toEqual([file, true]);
    }
    expect(page).not.toContain(FILES_LIST);
    expect(build(root, true).module()).toBe(page);
  });

  it('names no live root where the build has none, and no second one without a first', () => {
    const root = staged(STAGED);
    for (const env of [
      undefined,
      {},
      { VITE_SNOWLIGHT_LIVE_ROOT: '', VITE_SNOWLIGHT_LIVE_FALLBACK: SECOND },
    ]) {
      build(root, true, env).write();
      expect(written(root)).toMatchObject({ live: { root: null, fallback: null } });
    }
    build(root, true, { VITE_SNOWLIGHT_LIVE_ROOT: ROOT }).write();
    expect(written(root)).toMatchObject({ live: { root: ROOT, fallback: null } });
    // A mistyped root fails the build, as it does the page's.
    expect(() => {
      build(root, true, { VITE_SNOWLIGHT_LIVE_ROOT: 'http://live.snow.test/v1/' }).write();
    }).toThrow(/VITE_SNOWLIGHT_LIVE_ROOT/);
  });

  it('is not written in a build with no directory, or none of the data', () => {
    const nothing = mkdtempSync(path.join(tmpdir(), 'snowlight-data-files-'));
    folder = nothing;
    build(nothing, true).write();
    expect(readdirSync(nothing)).toEqual([]);
    rmSync(nothing, { recursive: true, force: true });

    const live = staged({ 'live/closings.json': '{}' });
    build(live, true).write();
    expect(existsSync(listFile(live))).toBe(false);
    rmSync(live, { recursive: true, force: true });

    const broken = staged({ 'schools/meta.b5c6259854.json': '{}' });
    build(broken, true).write();
    expect(existsSync(listFile(broken))).toBe(false);
    rmSync(broken, { recursive: true, force: true });

    const none = staged(STAGED);
    build(none, false).write();
    expect(existsSync(path.join(none, 'dist/data'))).toBe(false);
  });
});

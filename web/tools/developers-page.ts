import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { Plugin } from 'vite';

import { stateFolder } from '../src/data/state-format.ts';
import { listDataFiles } from './data-files.ts';
import { escapeHtml } from './html-copy.ts';
import { openSources, openVersion } from './open-files.ts';
import { dropComments } from './page-comments.ts';
import { writeStateFiles } from './state-files.ts';

/** Where the built page goes, so that /developers/ answers on the site's host. */
export const DEVELOPERS_FILE = 'developers/index.html';

/**
 * The API's address as the page prints it. Never the Worker's own, which would bind us to it
 * (docs/open-door.md).
 */
export const OPEN_ROOT = 'https://api.snowlightmap.com/open/v1';

const WEB = path.resolve(import.meta.dirname, '..');
/** The Worker's settings, and one answer of each kind as its real routes give it (api/test/open.test.ts). */
const WORKER = path.join(WEB, '../api/wrangler.toml');
const EXAMPLES = path.join(WEB, '../api/test/open-golden.json');

/**
 * Whether the API is switched on: OPEN_API in the Worker's own settings, so that the page and the
 * API can't be on and off apart. Only "on" is on, as in the Worker (api/src/index.ts).
 */
export function openApiOn(settings: string = readFileSync(WORKER, 'utf8')): boolean {
  return /^OPEN_API = "(.*)"$/mu.exec(settings)?.[1] === 'on';
}

interface Example {
  readonly ask: string;
  readonly answer: unknown;
}
export type Examples = Readonly<Record<string, Example>>;

/** The questions the page shows, and the example of each. */
const QUESTIONS = {
  school: 'one school',
  district: 'one district',
  state: 'one state',
  find: 'find an id',
} as const;

/** The words of an answer that the page explains. */
const WORDS = [
  ...['closed', 'delayed', 'remote', 'early_dismissal'],
  ...['some_schools', 'no_report', 'too_early', 'read_at', 'next_due'],
];

/** What can stand after a question (api/src/open/index.ts). */
const ADDED = [
  ['day-today', 'day=today'],
  ['day-next', 'day=next_school_day'],
  ['fresh', 'fresh=now'],
] as const;

/** The most entries of a list that an answer on the page shows; how many more there are follows. */
const LIST_MOST = 2;
/** A value stands in one line where it fits in this many characters. */
const LINE_MOST = 56;

/** One value of an answer that is no list and no object, as markup. */
function scalar(value: unknown): string {
  const text = escapeHtml(JSON.stringify(value));
  if (value === 'closed') return `<b>${text}</b>`;
  return value === 'delayed' ? `<b class="delayed">${text}</b>` : text;
}

const isPlain = (value: unknown): boolean => typeof value !== 'object' || value === null;
const nameOf = (name: string): string => `<i>${escapeHtml(JSON.stringify(name))}:</i> `;

/**
 * An answer as the page shows it: one line for each value, and for each small object, as JSON that
 * is easy to read on a phone. A line is an element of its own with its depth as a class, so that one
 * that runs on is set in under itself. Nothing is left out but the end of a long list, and that says
 * how much.
 */
export function answerMarkup(answer: unknown): string {
  const lines: string[] = [];
  const put = (depth: number, text: string): void => {
    lines.push(`<span class="in${String(depth)}">${text}</span>`);
  };
  const walk = (value: unknown, depth: number, before: string, after: string): void => {
    if (isPlain(value)) {
      put(depth, before + scalar(value) + after);
      return;
    }
    const list = Array.isArray(value);
    const [open, close] = list ? ['[', ']'] : ['{', '}'];
    const entries = Object.entries(value as object) as [string, unknown][];
    if (
      entries.length === 0 ||
      (entries.every(([, each]) => isPlain(each)) && JSON.stringify(value).length <= LINE_MOST)
    ) {
      const inner = entries.map(([name, each]) => (list ? '' : nameOf(name)) + scalar(each));
      const space = list || entries.length === 0 ? '' : ' ';
      put(depth, before + open + space + inner.join(', ') + space + close + after);
      return;
    }
    put(depth, before + open);
    const shown = list ? entries.slice(0, LIST_MOST) : entries;
    const rest = entries.length - shown.length;
    shown.forEach(([name, each], n) => {
      const last = n === shown.length - 1 && rest === 0;
      walk(each, depth + 1, list ? '' : nameOf(name), last ? '' : ',');
    });
    if (rest > 0) put(depth + 1, `<i>… ${String(rest)} more</i>`);
    put(depth, close + after);
  };
  walk(answer, 0, '', '');
  return lines.join('');
}

/** What the page's data-fill places hold, by name, as markup. */
export function fillsOf(examples: Examples): ReadonlyMap<string, string> {
  const fills = new Map(WORDS.map((word) => [word, word]));
  const prefix = `${new URL(OPEN_ROOT).pathname}/`;
  for (const [name, title] of Object.entries(QUESTIONS)) {
    const example = examples[title];
    if (example?.ask.startsWith(prefix) !== true) {
      throw new Error(`developers-page: no example "${title}" in ${EXAMPLES}`);
    }
    fills.set(name, escapeHtml(example.ask.slice(prefix.length)));
    fills.set(`${name}-answer`, answerMarkup(example.answer));
  }
  for (const [name, text] of ADDED) fills.set(name, text);
  // The one call that works as it stands, whoever runs it: a state is no made-up one. All in one line,
  // because not every shell goes on after a backslash. The page shows the address in a line of its own,
  // and on a phone in two, after its host.
  fills.set(
    'call',
    `curl -H "Authorization: Bearer <mark>$SNOW_KEY</mark>" <span class="address">"${OPEN_ROOT.replace('.com/', '.com<wbr>/')}/${fills.get('state') ?? ''}"</span>`,
  );
  return fills;
}

const PLACE = /(<code) data-fill="([\w-]+)"(>)(<\/code\s*>)/gu;

/** The page with each data-fill place filled, each of them once. */
export function fillCode(html: string, fills: ReadonlyMap<string, string>): string {
  const left = new Set(fills.keys());
  const filled = html.replace(PLACE, (_all, open: string, name: string, end: string, close) => {
    const fill = fills.get(name);
    if (fill === undefined || !left.delete(name)) {
      throw new Error(`developers-page: nothing to put into "${name}", or it is there twice`);
    }
    return `${open}${end}${fill}${String(close)}`;
  });
  if (filled.includes('data-fill=') || left.size > 0) {
    throw new Error(`developers-page: not every place is filled (${[...left].join(', ')})`);
  }
  return filled;
}

/**
 * Who the page may ask, as its policy names them: the address its first call is printed with, which
 * "Try it" asks (src/developers/try.ts), and the accounts API this build talks to, if it has one.
 */
export function apiSource(root: string | null): string {
  const origins = [OPEN_ROOT, ...(root === null ? [] : [root])].map((each) => new URL(each).origin);
  return [...new Set(origins)].join(' ');
}

export interface DevelopersPageSettings {
  /** False while the API is switched off: the build then writes no part of the page. */
  readonly shown: boolean;
  /** The accounts API's root (src/account/root.ts), or null where the build has none. */
  readonly apiRoot: string | null;
}

/** The page (developers.html, vite.developers.config.ts), filled in and written to DEVELOPERS_FILE. */
export function developersPage({ shown, apiRoot }: DevelopersPageSettings): Plugin {
  return {
    name: 'snowlight:developers-page',
    enforce: 'post',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        fillCode(
          dropComments(html).replace('%developers.api%', apiSource(apiRoot)),
          fillsOf(JSON.parse(readFileSync(EXAMPLES, 'utf8')) as Examples),
        ),
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const page = bundle['developers.html'];
        if (page === undefined)
          throw new Error('developers-page: the build has no developers.html');
        page.fileName = DEVELOPERS_FILE;
        if (!shown) for (const file of Object.keys(bundle)) Reflect.deleteProperty(bundle, file);
      },
    },
  };
}

/**
 * The state files (tools/state-files.ts), from the directory staged in public/`dataDir`, into the
 * build's folder for the version its open files have. The Worker finds them by that name; nothing on
 * the site names them, and `ship` is false while the API is off.
 */
export function stateFiles(dataDir: string, options: { readonly ship: boolean }): Plugin {
  let from = '';
  let to = '';
  return {
    name: 'snowlight:state-files',
    configResolved(config) {
      from = path.join(config.publicDir, dataDir);
      to = path.join(path.resolve(config.root, config.build.outDir), dataDir);
    },
    closeBundle() {
      const sources = options.ship ? openSources(listDataFiles(from)) : null;
      if (sources === null) return;
      const folder = path.join(to, stateFolder(openVersion(sources)));
      mkdirSync(folder, { recursive: true });
      writeStateFiles(from, sources, (name, text) => {
        writeFileSync(path.join(folder, name), text);
      });
    },
  };
}

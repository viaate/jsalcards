/**
 * Makes the two scripts of the school and district pages. The one they name is small: it carries the
 * opener (src/app/opener.ts), which asks for what the panel's answer needs, and asks for the map's
 * first script and for the other of the two beside it (src/pages/takeover-start.ts). The other
 * brings the map in (src/pages/takeover.ts): once the site is built, its index.html is read for what
 * a visitor of the front page gets from its HTML, and that goes into it.
 *
 * The page is taken apart piece by piece, and every piece is either known here or stops the build: a
 * tag added to index.html is then given its place here, and never goes missing on 136,000 pages
 * without a word.
 *
 * They are served from a folder under assets/, named by their bytes. The service worker keeps them
 * with the site's other files (src/pwa/config.ts PRECACHE_GLOBS).
 */
import { createHash } from 'node:crypto';
import path from 'node:path';
import { Script } from 'node:vm';

import { build, minifySync } from 'vite';

import { ANSWER_MARK } from './front-answer.ts';

/** The front page, taken apart. */
export interface FrontParts {
  readonly attributes: readonly (readonly [string, string])[];
  readonly viewport: string;
  readonly head: string;
  readonly body: string;
  /** The map in words (#words), as its own script leaves it (index.html), with no answer yet. */
  readonly words: string;
  readonly title: string;
  readonly description: string;
  readonly app: string;
  /** The head's line that asks for the opener (tools/opener.ts), and its other small scripts. */
  readonly opener: string;
  readonly scripts: readonly string[];
}

const HEAD_PIECE =
  /\s*(?:<(script|style|title)\b([^>]*)>([\s\S]*?)<\/\1>|<(meta|link)\b([^>]*?)\/?>)\s*/uy;
const ATTRIBUTE = /([\w:-]+)(?:=(?:"([^"]*)"|([^\s"'>]+)))?/gu;

/** Text as an element's own, its character references read: those index.html is written with. */
function plain(html: string): string {
  return html
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&amp;/gu, '&');
}

function attributesOf(text: string): Map<string, string> {
  return new Map(
    [...text.matchAll(ATTRIBUTE)].map(([, name = '', quoted, bare = '']) => [name, quoted ?? bare]),
  );
}

/** What the built index.html brings to a page that is not it. */
export function frontParts(html: string): FrontParts {
  const whole =
    /^\s*<!doctype html>\s*<html([^>]*)>\s*<head>([\s\S]*?)<\/head>\s*<body>([\s\S]*)<\/body>\s*<\/html>\s*$/iu.exec(
      html,
    );
  if (whole === null) throw new Error('page takeover: index.html is not the page this knows');
  const [, rootText = '', headText = '', wholeBody = ''] = whole;
  const { words, rest: bodyText } = wordsOf(wholeBody);
  if (/<script\b/iu.test(bodyText)) {
    throw new Error('page takeover: a script in index.html’s body would not run on the pages');
  }
  const attributes = [...attributesOf(rootText)].filter(([name]) => name !== 'lang');
  let viewport = '';
  let title = '';
  let description = '';
  let app = '';
  let opener = '';
  const kept: string[] = [];
  const scripts: string[] = [];
  let at = 0;
  while (at < headText.trimEnd().length) {
    HEAD_PIECE.lastIndex = at;
    const found = HEAD_PIECE.exec(headText);
    if (found === null) {
      throw new Error(`page takeover: index.html’s head has ${headText.slice(at, at + 80)}`);
    }
    at = HEAD_PIECE.lastIndex;
    const [piece, block, blockText = '', inside = '', , emptyText = ''] = found;
    const tag = block ?? found[4] ?? '';
    const own = attributesOf(block === undefined ? emptyText : blockText);
    const name = own.get('name') ?? '';
    if (tag === 'title') title = plain(inside);
    else if (tag === 'style') kept.push(piece.trim());
    else if (tag === 'link') {
      const rel = own.get('rel') ?? '';
      if (rel === 'canonical') {
        throw new Error(
          'page takeover: index.html names a canonical address, as the waitlist does',
        );
      }
      // The page has its own icon.
      if (rel !== 'icon') kept.push(piece.trim());
    } else if (tag === 'meta') {
      if (name === 'viewport') viewport = plain(own.get('content') ?? '');
      else if (name === 'description') description = plain(own.get('content') ?? '');
      // The page says these of itself, for its own preview and its own charset.
      else if (!own.has('charset') && !own.has('property') && !name.startsWith('twitter:')) {
        kept.push(piece.trim());
      }
    } else if (own.get('type') === 'module') app = own.get('src') ?? '';
    else if (own.get('type') === 'application/json') kept.push(piece.trim());
    // The front page's canonical address, which it adds where the address is its own.
    else if (own.size === 0 && inside.includes('data-front')) continue;
    // The front page's own redirect, for its bare address, and its facts for a search engine.
    else if (own.has('data-get-redirect') || own.get('type') === 'application/ld+json') continue;
    else if (own.size > 0) {
      throw new Error(`page takeover: index.html has an unknown script, ${blockText}`);
    } else if (inside.includes('snowlightOpener=')) opener = inside;
    else scripts.push(inside);
  }
  const missing = Object.entries({ viewport, title, description, app, opener }).filter(
    ([, value]) => value === '',
  );
  if (missing.length > 0 || scripts.length !== 2 || !/\sid="?app\b/u.test(bodyText)) {
    throw new Error(
      `page takeover: index.html lacks ${missing.map(([name]) => name).join(', ')} or a script`,
    );
  }
  const parts = { attributes, viewport, title, description, app, opener, scripts };
  return { ...parts, head: kept.join(''), body: bodyText.trim(), words };
}

/** The words, and what takes the plain ones out where scripts run, sets the rest apart, and reads #find=. */
const WORDS = /<section id="?words"?>([\s\S]*?)<\/section>\s*<script>([\s\S]*?)<\/script>/u;
/** The words for a reader with no script, one plain block wherever it stands among the others. */
const PLAIN_WORDS = /<div class="?plain-words"?[^>]*>(?:(?!<div\b)[\s\S])*?<\/div>\s*/u;
const PLAIN_WORDS_OUT = /querySelector\((["'`])div\1\)\.remove\(\)/u;

/**
 * The front page's words, taken out of its body with the script beside them, which has done its part
 * here: the words for a reader with no script are out, and the answer waits for the map (app/words.ts).
 */
function wordsOf(body: string): { readonly words: string; readonly rest: string } {
  const found = WORDS.exec(body);
  const [whole = '', inside = '', script = ''] = found ?? [];
  const rest = inside.replace(PLAIN_WORDS, '');
  if (!rest.includes(ANSWER_MARK) || /<div\b/u.test(rest) || !PLAIN_WORDS_OUT.test(script))
    throw new Error('page takeover: index.html’s words are not the ones this knows');
  const said = rest.replace(ANSWER_MARK, '<p data-at></p>').trim();
  return {
    words: `<section id="words" class="sr-only">${said}</section>`,
    rest: body.replace(whole, () => ''),
  };
}

/**
 * The opener's chunk, served at `file`, as a function that runs it and gives what it exports. It
 * names other files by where it is itself, which a script that is no module has to be told.
 */
export function openerFunction(code: string, file: string): string {
  const body = code
    .replace(/\n?\/\/# sourceMappingURL=\S+\s*$/u, '')
    .trimEnd()
    .replaceAll('import.meta.url', `new URL(${JSON.stringify(file)},location.href)`);
  const found = /export\s*\{([^{}]*)\};?$/u.exec(body);
  if (found === null || /\bimport\b\s*[^.(\s]/u.test(body)) {
    throw new Error('page takeover: the opener’s chunk is not one this can carry');
  }
  const names = (found[1] ?? '').split(',').map((each) => {
    const [local = '', shown = local] = each.trim().split(/\s+as\s+/u);
    return `${shown}:${local}`;
  });
  return `()=>{${body.slice(0, found.index)};return{${names.join(',')}}}`;
}

/**
 * The files the app starts with once its first script runs: the address store's, the services'
 * (src/app/boot.ts) and the formatters', with all they import, each before what needs it. The
 * opener's chunk, `code`, lists them with the panel's, and so says which files of those names are
 * the app's own.
 */
export function startFiles(
  code: string,
  file: string,
  read: (address: string) => string,
): readonly string[] {
  const folder = path.posix.dirname(file);
  const roots = ['url-store', 'boot', 'copy-format'].map((name) => {
    const found = new Set(code.match(new RegExp(`(?<![\\w-])${name}-[\\w-]{6,10}\\.js`, 'gu')));
    const [only] = found;
    if (only === undefined || found.size > 1)
      throw new Error(`page takeover: the opener names ${String(found.size)} files of ${name}`);
    return `${folder}/${only}`;
  });
  const files = new Set<string>();
  const seen = new Set<string>();
  const add = (address: string): void => {
    if (seen.has(address)) return;
    seen.add(address);
    for (const [, from = ''] of read(address).matchAll(
      /(?:from|import)\s*["'`](\.\/[^"'`]+)["'`]/gu,
    ))
      // Not the app's first script, which is asked for before all of them.
      if (!from.startsWith('./index-')) add(path.posix.join(folder, from));
    files.add(address);
  };
  roots.forEach(add);
  return [...files];
}

/** The head's opener line, with the opener's code beside it in place of a request for it. */
export function openerHere(line: string): { readonly file: string; readonly line: string } {
  const asks = /import\(([`'"])([^`'"]+)\1\)/u.exec(line);
  if (asks === null) throw new Error('page takeover: the opener’s line asks for no file');
  return {
    file: asks[2] ?? '',
    line: line.replace(asks[0], () => 'Promise.resolve().then(snowlightOpenerHere)'),
  };
}

/**
 * The front page's small scripts as a page runs them: long read by then, it has no place to write
 * into, so the style sheet a kept theme brings is added to its head (and waited for:
 * src/pages/takeover.ts).
 */
export function scriptsHere(scripts: readonly string[]): readonly string[] {
  const here = scripts.map((script) =>
    script.replace('document.write(', "document.head.insertAdjacentHTML('beforeend',"),
  );
  if (
    here.filter((script, i) => script !== scripts[i]).length !== 1 ||
    here.join('').includes('.write(')
  )
    throw new Error('page takeover: index.html writes more, or less, than its theme’s style sheet');
  return here;
}

/** One of src/pages/'s entries, bundled on its own, as `name`. */
async function bundled(root: string, entry: string, name: string): Promise<string> {
  const result = await build({
    configFile: false,
    root,
    logLevel: 'silent',
    publicDir: false,
    build: {
      write: false,
      emptyOutDir: false,
      minify: true,
      sourcemap: false,
      target: 'es2022',
      lib: { entry: path.join(root, 'src', 'pages', entry), formats: ['iife'], name },
    },
  });
  for (const out of (Array.isArray(result) ? result : [result]) as { output?: unknown[] }[]) {
    for (const item of out.output ?? []) {
      const chunk = item as { type?: string; code?: string };
      if (chunk.type === 'chunk' && typeof chunk.code === 'string') return chunk.code.trim();
    }
  }
  throw new Error(`page takeover: bundling src/pages/${entry} gave no script`);
}

export interface TakeoverInputs {
  /** The web root, where the source is. */
  readonly root: string;
  /** The built index.html. */
  readonly html: string;
  /** Reads a built file by its address on the site ("/assets/…"). */
  readonly read: (address: string) => string;
  /** The live refresh's address, in a build that names a live root. */
  readonly live: string | null;
  /** The address of what reads a page's own newer copy, in such a build too. */
  readonly renew: string | null;
}

/** A script of the pages: its address and its text. */
export interface PageScript {
  readonly path: string;
  readonly code: string;
}

/** One function around it all, never strict: small scripts set the page's globals by bare names. */
function scriptOf(...parts: readonly string[]): PageScript {
  const made = minifySync('page.js', `(()=>{${parts.join('')}})();\n`, { module: false });
  if (made.errors.length > 0) {
    throw new Error(`page takeover: ${made.errors.map((error) => error.message).join('; ')}`);
  }
  const code = `${made.code.trim()}\n`;
  // Read once as the browser reads it, a classic script: what only a module may say stops here.
  new Script(code);
  const hash = createHash('sha256').update(code).digest('hex').slice(0, 6);
  return { path: `/assets/p/${hash}.js`, code };
}

/** The pages' scripts: the one they name, and the one it asks for. */
export async function takeoverScripts(
  inputs: TakeoverInputs,
): Promise<{ readonly first: PageScript; readonly rest: PageScript }> {
  const { opener, scripts, ...front } = frontParts(inputs.html);
  const { root, live, renew } = inputs;
  const keep = JSON.stringify({ live, renew }).slice(1, -1);
  const here = openerHere(opener);
  const opened = inputs.read(here.file);
  const run = (code: string): string => `()=>{${code}\n}`;
  const rest = scriptOf(
    `${await bundled(root, 'takeover-entry.ts', 'snowlightTakeover')}\n`,
    `snowlightTakeover.takeOver({front:${JSON.stringify(front)},${keep},`,
    `scripts:[${scriptsHere(scripts).map(run).join(',')}]});`,
  );
  const first = scriptOf(
    `${await bundled(root, 'takeover-start.ts', 'snowlightStart')}\n`,
    `const snowlightOpenerHere=${openerFunction(opened, here.file)};\n`,
    `snowlightStart.startPage({ask:${run(here.line)},`,
    `${JSON.stringify({ app: [front.app, ...startFiles(opened, here.file, inputs.read)], rest: rest.path }).slice(1, -1)},${keep}});`,
  );
  return { first, rest };
}

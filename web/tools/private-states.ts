/**
 * The state of every school outside a district, for the running map (src/app/words.ts), as the
 * module `virtual:snowlight/private-states`: a public school's id starts with its state's number,
 * and a private school's does not say it. The staged details files do (npm run stage), and the map
 * reads those one school at a time, so the build hands the states on whole: one letter a school, in
 * the directory's order, about 3 kB compressed, in a script of its own that loads after the map.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { Plugin } from 'vite';

import { plainPath } from '../src/data/paths.ts';
import { listDataFiles } from './data-files.ts';

export const PRIVATE_STATES_MODULE = 'virtual:snowlight/private-states';
const RESOLVED_ID = `\0${PRIVATE_STATES_MODULE}`;
const DETAILS_INDEX = 'schools/details/index.json';
/** A details row (src/data/details-format.ts): its id, its district's position and its state. */
const ID = 0;
const DISTRICT = 3;
const STATE = 8;

/**
 * The schools of `rows` with no district, in order: the states there are, and for each school the
 * letter of its state in that list, from "0" on.
 */
export function packStatesOf(rows: Iterable<readonly unknown[]>): {
  readonly states: string;
  readonly schools: string;
} {
  const states: string[] = [];
  let schools = '';
  for (const row of rows) {
    if (row[DISTRICT] !== null) continue;
    const state = String(row[STATE]);
    if (!/^[A-Z]{2}$/u.test(state)) throw new Error(`no state of school ${String(row[ID])}`);
    let at = states.indexOf(state);
    if (at < 0) at = states.push(state) - 1;
    schools += String.fromCharCode(0x30 + at);
  }
  return { states: states.join(''), schools };
}

/** Every details row staged in `dir` (public/data/), in the directory's order. */
function* stagedRows(dir: string): Generator<readonly unknown[]> {
  const index = listDataFiles(dir).find((file) => plainPath(file) === DETAILS_INDEX);
  if (index === undefined) return;
  const read = (file: string): unknown => JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
  const { files } = read(index) as { files: readonly string[] };
  for (const file of files) {
    yield* (read(path.join(path.dirname(index), file)) as { rows: (readonly unknown[])[] }).rows;
  }
}

/** The plugin, for data published under `dataDir` ("data/") of the site. */
export function privateStates(dataDir: string, options: { readonly ship?: boolean } = {}): Plugin {
  let dir = '';
  return {
    name: 'snowlight:private-states',
    configResolved(config) {
      dir = config.publicDir === '' ? '' : path.join(config.publicDir, dataDir);
    },
    resolveId: (id) => (id === PRIVATE_STATES_MODULE ? RESOLVED_ID : null),
    load(id) {
      if (id !== RESOLVED_ID) return null;
      const rows = dir === '' || options.ship === false ? [] : stagedRows(dir);
      const { states, schools } = packStatesOf(rows);
      return `export const PRIVATE_STATES = ${JSON.stringify(states)};\nexport const PRIVATE_SCHOOLS = ${JSON.stringify(schools)};\n`;
    },
  };
}

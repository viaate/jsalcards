/**
 * schools/states/<format>/<version>/<st>.json: every school of one state by its position in the
 * directory, small enough for the API for other people's programs (docs/open-api.md) to name a
 * whole state's closings from. The build writes them from the staged directory
 * (tools/state-files.ts); only the Worker reads them (api/src/open/source.ts), the page never.
 *
 * <version> is the open files' own (tools/open-files.ts openVersion): it is made from the names of
 * the directory's files, so the Worker finds it from data/files.json, and a file under it never
 * changes. A district's schools are one run of positions, but for the few with a school in the
 * next state: such a district has a row for each run its own state holds, one after the other.
 *
 * This module has no imports but types, so Node and the Worker load it directly.
 */

import type { OpenStamp } from './open-format.ts';

/** The files' format: a change of it changes every file's address. */
export const STATE_FORMAT = 1;

/** The folder of the files of `version`, in the data folder. */
export function stateFolder(version: string): string {
  return `schools/states/${String(STATE_FORMAT)}/${version}/`;
}

/** Columns: a row's names and ids are lines of one text each. */
export interface StateFile {
  readonly v: typeof STATE_FORMAT;
  readonly directory: OpenStamp;
  /** The USPS code. */
  readonly state: string;
  /** Runs of positions, ascending: `gap` from the end of the one before (the first: its position). */
  readonly districts: {
    readonly gap: readonly number[];
    readonly count: readonly number[];
    readonly ids: string;
    readonly names: string;
  };
  /** The schools in no district, by position, ascending. */
  readonly others: {
    readonly at: readonly number[];
    readonly ids: string;
    readonly names: string;
    readonly cities: string;
  };
}

/** A school as the files are made from it, its names as the page shows them. */
export interface StateSchool {
  readonly position: number;
  readonly id: string;
  readonly name: string;
  readonly city: string;
  readonly state: string;
  readonly district: { readonly id: string; readonly name: string } | null;
}

/** The files of `schools`, which come in the directory's order, by their states' codes. */
export function packStates(
  schools: Iterable<StateSchool>,
  directory: OpenStamp,
): Map<string, StateFile> {
  interface Building {
    readonly runs: { readonly id: string; readonly name: string; from: number; to: number }[];
    readonly others: StateSchool[];
  }
  const states = new Map<string, Building>();
  let last = -1;
  for (const school of schools) {
    if (school.position <= last) throw new Error('the schools are not in the directory’s order');
    last = school.position;
    let state = states.get(school.state);
    if (state === undefined) states.set(school.state, (state = { runs: [], others: [] }));
    if (school.district === null) {
      state.others.push(school);
      continue;
    }
    const run = state.runs.at(-1);
    if (run?.id === school.district.id && run.to === school.position) run.to += 1;
    else state.runs.push({ ...school.district, from: school.position, to: school.position + 1 });
  }
  const lines = (values: readonly string[]): string => {
    if (values.some((value) => value.includes('\n'))) throw new Error('a name of two lines');
    return values.join('\n');
  };
  return new Map(
    [...states].map(([state, { runs, others }]) => [
      state,
      {
        v: STATE_FORMAT,
        directory,
        state,
        districts: {
          gap: runs.map(({ from }, n) => from - (runs[n - 1]?.to ?? 0)),
          count: runs.map(({ from, to }) => to - from),
          ids: lines(runs.map(({ id }) => id)),
          names: lines(runs.map(({ name }) => name)),
        },
        others: {
          at: others.map(({ position }) => position),
          ids: lines(others.map(({ id }) => id)),
          names: lines(others.map(({ name }) => name)),
          cities: lines(others.map(({ city }) => city)),
        },
      },
    ]),
  );
}

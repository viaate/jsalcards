/**
 * A page's past winters (render.ts pastSection): what the standing file the predictions file
 * names (data/standing.ts) says of a school's district, or of a private school itself. For each
 * kind of alert:
 *
 * - how often it comes here, as the panel's place row says it (its title and its count, after
 *   whose county it counts for a private school or a district of charter and online schools
 *   alone), and the snow usual here on its days, as the panel's snow row says it (app/steps.ts);
 * - the unit's past days of the kind as plain counts: from a state's complete record, its days
 *   closed, at home and with school, and on about how many of them the districts near it had no
 *   school; from closing lists alone, what those lists show. Nothing here says that a district
 *   closes easily or not: only the panel's habit block does (data/habit.ts), from the pipeline's
 *   own word for it.
 *
 * None of it is a day's forecast: the place row's last sentence, which says how its part moved a
 * day's chance, is left out. So a page says the same from build to build until the predictions
 * file names another standing file.
 *
 * Whose they are is found as the panel's chance finds them (lines.ts stepsOf): the school's
 * district, or the private school by its place in the predictions file's schools. There are none
 * (null) without the standing file, with one for another directory than the predictions file's,
 * or a predictions file for another directory than the pages', and for a unit the file says
 * nothing of. A kind whose values the panel's words refuse is left out, as the panel shows no why
 * rather than a wrong one.
 */

import { CLASSES, unitOf, usualOf } from '../app/steps.ts';
import type { StepsSource, Unit } from '../app/steps.ts';
import { chanceFormat } from '../copy-chance.ts';
import type { StepClass } from '../copy-chance.ts';
import { sameStamp } from '../data/school-day.ts';
import type { StandingFile } from '../types/generated/index.ts';
import { stepsOf } from './lines.ts';
import type { LiveContext } from './lines.ts';

const { build, row } = chanceFormat.plain;

/** One part of a page's past winters: its title, then what it says under it. */
export interface PastPart {
  readonly title: string;
  /** A count for each kind of day a complete record has ("Closed 2"); empty for any other part. */
  readonly key: readonly string[];
  /** A complete record's no-school days ("No school on 7 of 13."), in strong type, or null. */
  readonly lead: string | null;
  /** Its sentences, a paragraph each. */
  readonly lines: readonly string[];
}

/**
 * The past winters of a school's unit (`school`, its position, and `district`, its district's or
 * -1; `school` null for a district's page), `name` its name as its chance section says it (the
 * district's short name, or the private school's own): every kind's parts, in the standing file's
 * order of the kinds, or null where there are none.
 */
export function pastWinters(
  context: LiveContext,
  school: number | null,
  district: number,
  name: string,
): readonly PastPart[] | null {
  const { predictions } = context.live;
  if (predictions === null || !sameStamp(predictions.directory, context.stamp)) return null;
  const found = stepsOf(context, school, district);
  if (found === null) return null;
  let source: StepsSource;
  try {
    source = { ...found, file: unitFile(found) };
  } catch {
    // Rows that are not lists of rows: unitOf would refuse every kind of them too.
    return null;
  }
  const parts: PastPart[] = [];
  for (const klass of CLASSES) {
    try {
      parts.push(...kindParts(source, klass, name));
    } catch {
      // A value the panel's words refuse: this kind left out rather than said wrong.
    }
  }
  return parts.length === 0 ? null : parts;
}

/** One kind's parts: how often it comes and its usual snow, then the unit's past days of it. */
function kindParts(source: StepsSource, klass: StepClass, name: string): PastPart[] {
  const unit = unitOf(source, klass, name);
  if (unit === null) return [];
  const { file } = source;
  const parts: PastPart[] = [];
  const days = unit.winter === null ? null : (unit.winter[CLASSES.indexOf(klass)] ?? null);
  if (days !== null) {
    const ref = file.ref[klass];
    // The place row (app/steps.ts classView), its sentence on the day's chance left out.
    const said: string[] = [];
    if (unit.school) said.push(row.placeCountyPrivate);
    else if (unit.borrowed) said.push(row.placeCountyWhy(unit.name));
    said.push(build.placeCount(days, ref));
    // The snow row's usual (forecastRows), under the place row that names the kind of day.
    const usual = source.unit.kind === 'district' ? usualOf(file, klass, source.unit.index) : null;
    parts.push({
      title: build.placeTitle(klass, days > ref, days, ref),
      key: [],
      lead: null,
      lines: [
        said.join(' '),
        ...(usual === null ? [] : [row.usual(usual.u, usual.b)]),
        // The snow row's note that the usual is its main schools' (forecastRows, COPY-RULES 2).
        ...(usual !== null && !unit.school && !unit.one && unit.mixed ? [row.mainOnly] : []),
      ],
    });
  }
  const past = pastDays(unit, klass);
  if (past !== null) parts.push(past);
  return parts;
}

/** The unit's past days of the kind as plain counts, or null where the file holds none. */
function pastDays(unit: Unit, klass: StepClass): PastPart | null {
  const title = build.recordTitle(unit.name, klass);
  if (unit.full !== null) {
    const { noSchool, home, of, same100 } = unit.full;
    const closed = noSchool - home;
    const school = of - noSchool;
    return {
      title,
      key: [
        ...(closed > 0 ? [build.keyClosed(closed)] : []),
        ...(home > 0 ? [build.keyRemote(home)] : []),
        ...(school > 0 ? [build.keySchool(school)] : []),
      ],
      lead: build.recordLead(noSchool, of),
      lines: [build.recordNear(of, same100 / 100)],
    };
  }
  const { record } = unit;
  if (record === null || record.of <= 0) return null;
  return {
    title,
    key: [],
    lead: null,
    lines: [build.recordLists(unit.name, record.closed, record.of)],
  };
}

// Each unit's rows, found once a file ----------------------------------------------------------

type Rows = readonly (readonly number[])[];
type ByClass = Readonly<Record<StepClass, Rows>>;

/** Each list of rows by the unit in its first column, the unit's rows in their order. */
const byUnit = new WeakMap<Rows, Map<number, Rows>>();

/** The rows of `rows` for `unit`, in their order: what a search of `rows` for it meets. */
function unitRows(rows: Rows, unit: number): Rows {
  let found = byUnit.get(rows);
  if (found === undefined) {
    const made = new Map<number, (readonly number[])[]>();
    for (const one of rows) {
      const key = one[0];
      if (key === undefined) continue;
      const list = made.get(key);
      if (list === undefined) made.set(key, [one]);
      else list.push(one);
    }
    found = made;
    byUnit.set(rows, found);
  }
  return found.get(unit) ?? [];
}

/** Each class's rows for `unit` alone. */
function cut<T extends ByClass>(lists: T, unit: number): T {
  const out: Record<string, Rows> = {};
  for (const klass of CLASSES) {
    // A list the file lacks stays as it is, so unitOf finds no row for it, as in the whole file.
    const rows: unknown = lists[klass];
    out[klass] = Array.isArray(rows) ? unitRows(rows as Rows, unit) : (rows as Rows);
  }
  return out as T;
}

/**
 * The standing file as unitOf reads one unit of it, each list of rows it searches by the unit (a
 * district's region, held, record and complete record rows; a private school's record rows, and
 * its held rows by its row) cut to the unit's own, in their order. unitOf finds in it just what
 * it finds in the whole file, and a build that reads every unit reads each list once, not once a
 * unit.
 */
function unitFile(source: StepsSource): StandingFile {
  const { file, unit } = source;
  if (unit.kind === 'district') {
    const i = unit.index;
    return {
      ...file,
      region: cut(file.region, i),
      held: cut(file.held, i),
      record: cut(file.record, i),
      ...(file.record_full === undefined ? {} : { record_full: cut(file.record_full, i) }),
    };
  }
  const own = file.private;
  return {
    ...file,
    private: {
      ...own,
      held: cut(own.held, own.of[unit.index] ?? -1),
      record: cut(own.record, unit.index),
    },
  };
}

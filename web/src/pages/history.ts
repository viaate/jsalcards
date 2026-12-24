/**
 * A page's past winters (render.ts pastSection): what the standing file the predictions file
 * names (data/standing.ts) says of a school's district, or of a private school itself, in the
 * school panel's own words for it in its why's build-up (app/steps.ts). For each kind of alert:
 *
 * - how often it comes here, as the panel's place row says it (its title and its count, after
 *   whose county it counts for a private school or a district of charter and online schools
 *   alone), and the snow usual here on its days, but only from its own county's days: a usual
 *   topped up from its whole region (POOLED) is a number for the panel's sum, not a fact about the
 *   place, and would tell Orlando that over an inch of snow is usual there;
 * - the unit's past days of the kind, as the panel's habit box says them (its title, its key, its
 *   lead and its text).
 *
 * None of it is a day's forecast: the place row's last sentence, which says how its part moved a
 * day's chance, and the habit box's ending, which names a day's chance, are left out. So a page
 * says the same from build to build until the predictions file names another standing file.
 *
 * Whose they are is found as the panel's chance finds them (lines.ts stepsOf): the school's
 * district, or the private school by its place in the predictions file's schools. There are none
 * (null) without the standing file, with one for another directory than the predictions file's,
 * or a predictions file for another directory than the pages', and for a unit the file says
 * nothing of. A kind whose values the panel's words refuse is left out, as the panel shows no why
 * rather than a wrong one.
 */

import { CLASSES, habitView, unitOf, usualOf } from '../app/steps.ts';
import type { StepsSource } from '../app/steps.ts';
import { chanceFormat } from '../copy-chance.ts';
import { pagesCopy, pagesFormat } from '../copy-pages.ts';
import type { StepClass } from '../copy-chance.ts';
import { sameStamp } from '../data/school-day.ts';
import type { StandingFile } from '../types/generated/index.ts';
import { stepsOf } from './lines.ts';
import type { LiveContext } from './lines.ts';

const { build, row } = chanceFormat.plain;

/**
 * The standing file's flags for a usual snow that leans on days from outside the district's own
 * county (pipeline/snowlight/schemas/standing.py FLAG_POOL_REGION, and FLAG_POOL_NONE where not
 * even its region has any). The panel's sum may use it; a page never says it is usual here.
 */
const POOLED: Readonly<Record<StepClass, number>> = {
  advisory: 8 | 16,
  warning: 32 | 64,
  cold: 0,
};

/** One part of a page's past winters: the panel's title for it, then what it says under it. */
export interface PastPart {
  readonly title: string;
  /** The habit box's key, a label for each kind of day it has ("Closed 2"); empty for a row. */
  readonly key: readonly string[];
  /** The habit box's lead, in strong type before its first line, or null. */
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
      const more = kindParts(source, klass, name);
      // The note on its charter and online schools holds for every kind: said once.
      const noted = parts.some((part) => part.lines.includes(row.mainOnly));
      parts.push(
        ...more.map((part) =>
          noted ? { ...part, lines: part.lines.filter((line) => line !== row.mainOnly) } : part,
        ),
      );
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
    const usual =
      source.unit.kind === 'district' &&
      // Where such days almost never come, no snow is usual on them.
      Math.round(days * 10) > 0 &&
      ((file.flags[source.unit.index] ?? 0) & POOLED[klass]) === 0
        ? usualOf(file, klass, source.unit.index)
        : null;
    parts.push({
      title: build.placeTitle(klass, days > ref, days, ref),
      key: [],
      lead: null,
      lines: [
        said.join(' '),
        ...(usual === null ? [] : [pagesFormat.usualSnow(usual.u, usual.b, klass)]),
        // The snow row's note that the usual is its main schools' (forecastRows, COPY-RULES 2).
        ...(usual !== null && !unit.school && !unit.one && unit.mixed ? [pagesCopy.mainOnly] : []),
      ],
    });
  }
  // The habit box, with no ending: the panel shows it only with a lead or a text to say.
  const habit = habitView(unit, klass, null, unit.name);
  if (habit.lead !== null || habit.text !== null) {
    parts.push({
      title: habit.title,
      key: habit.key.map((item) => item.label),
      lead: habit.lead,
      lines: habit.text === null ? [] : [habit.text],
    });
  }
  return parts;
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

/**
 * The answer the build writes into the front page (index.html's #words) and at the top of
 * /schools/: whether schools are closed today or tomorrow and the chance of a snow day, across the
 * country (copy-answer.ts has its words, data/answer.ts its counts). With it go the facts the
 * running map cannot read for itself (pages/now.json, app/words.ts): each state's highest chance,
 * which is in a file the map spares most visitors, and the names of the few units posted.
 *
 * tools/front-answer.ts writes the front page's part into the built index.html, after the worker's
 * list of files is made, so a new sentence never makes a new worker.
 */
import { underWay } from '../app/chance.ts';
import { answerFormat } from '../copy-answer.ts';
import type { AnswerChance, AnswerInput } from '../copy-answer.ts';
import { answerInput, daysAhead, fewUnits, noDayAhead, overLow } from '../data/answer.ts';
import type { AnswerFacts, AnswerPlaces, UnitKey } from '../data/answer.ts';
import { isSchoolDay } from '../data/school-calendar.ts';
import { PREDICTIONS_FRESH_MS, sameStamp } from '../data/school-day.ts';
import { parseInstant } from '../state/instant.ts';
import type { LocalDate } from '../types/generated/index.ts';
import { closingsAt } from './lines.ts';
import type { LiveContext } from './lines.ts';
import { piecesMarkup } from './render.ts';

/** The running map's facts, beside the pages' style sheet: never precached, never routed. */
export const NOW_FILE = 'pages/now.json';

/** A district's or a private school's chance of no school for a day that is still to come. */
export interface UnitChance {
  readonly unit: { readonly district: number } | { readonly school: number };
  readonly state: string;
  readonly day: LocalDate;
  readonly noSchool: number;
}

/**
 * Every chance the predictions file gives for a school day that is not under way at the build; null
 * without a file a page may use.
 */
export function unitChances(context: LiveContext, places: AnswerPlaces): UnitChance[] | null {
  const { predictions, builtAt } = context.live;
  if (predictions === null || !sameStamp(predictions.directory, context.stamp)) return null;
  const made = parseInstant(predictions.generated_at);
  if (made === null || Math.abs(builtAt.getTime() - made.getTime()) > PREDICTIONS_FRESH_MS) {
    return null;
  }
  const out: UnitChance[] = [];
  const over = new Map<string, boolean>();
  const started = (day: LocalDate, zone: string): boolean => {
    const key = `${zone} ${day}`;
    let known = over.get(key);
    if (known === undefined) over.set(key, (known = underWay(day, builtAt, zone, null)));
    return known;
  };
  type Days = (typeof predictions.districts)[number]['days'];
  const take = (unit: UnitChance['unit'], state: string | null, zone: string, days: Days): void => {
    if (state === null) return;
    days.forEach((value, i) => {
      const day = predictions.days[i];
      if (day === undefined || value.state !== 'forecast') return;
      if (!isSchoolDay(day) || started(day, zone)) return;
      out.push({ unit, state, day, noSchool: value.p_no_school });
    });
  };
  for (const { district, time_zone: zone, days } of predictions.districts) {
    take({ district }, places.stateOfDistrict(district), zone, days);
  }
  for (const { school, zone, days } of predictions.schools ?? []) {
    take(
      { school },
      places.stateOfSchool(school),
      predictions.zones?.[zone] ?? '',
      days.flatMap((index) => predictions.outlooks?.[index] ?? []),
    );
  }
  return out;
}

/** What each state of the map has for the days a chance is still said for. */
export interface StateChances {
  /** The file's days still ahead (data/answer.ts daysAhead). */
  readonly days: readonly LocalDate[];
  /** Each state's highest chance for each of the days, in whole percent; null where it has none. */
  readonly states: readonly (readonly [code: string, percents: readonly (number | null)[]])[];
}

/** The highest chance of each of the map's `states` for each of the file's `days` still ahead. */
export function stateChances(
  chances: readonly UnitChance[],
  days: readonly LocalDate[],
  states: Iterable<string>,
  now: Date,
): StateChances {
  const ahead = daysAhead(days, now);
  const most = new Map<string, number>();
  for (const { state, day, noSchool } of chances) {
    const key = `${state} ${day}`;
    most.set(key, Math.max(most.get(key) ?? 0, Math.round(noSchool * 100)));
  }
  return {
    days: ahead,
    states: [...states].map((state) => [
      state,
      ahead.map((day) => most.get(`${state} ${day}`) ?? null),
    ]),
  };
}

/**
 * The most each state's chances give for each day still ahead, in percent, for the states over
 * LOW_CHANCE, highest first; null where one of the map's states has no chance for one of the days,
 * since the answer speaks for every state it does not name.
 */
export function chanceOf(
  chances: readonly UnitChance[],
  fileDays: readonly LocalDate[],
  mapStates: Iterable<string>,
  now: Date,
): AnswerChance | null {
  const { days, states } = stateChances(chances, fileDays, mapStates, now);
  if (days.length === 0) return noDayAhead(now);
  const rows: [string, number[]][] = [];
  for (const [state, each] of states) {
    const percents = each.filter((percent) => percent !== null);
    if (percents.length < days.length) return null;
    rows.push([state, percents]);
  }
  return { none: false, days, over: overLow(rows) };
}

export interface BuiltAnswer {
  readonly facts: AnswerFacts;
  /** Null where no page may say (no closings file, or one too old). */
  readonly input: AnswerInput | null;
}

/** The answer at the build. `states` are those with a school; `name` gives a unit's name, place, page and schools. */
export function builtAnswer(
  context: LiveContext,
  places: AnswerPlaces,
  chances: readonly UnitChance[] | null,
  states: Iterable<string>,
  name: (key: UnitKey) => AnswerFacts['names'][string],
): BuiltAnswer {
  const { closings, predictions, builtAt } = context.live;
  const usable = closingsAt(context) === null ? null : closings;
  const units = usable === null ? [] : fewUnits(usable, builtAt, places);
  const facts: AnswerFacts = {
    v: 1,
    at: chances === null ? null : (predictions?.generated_at ?? null),
    chance: chances === null ? null : chanceOf(chances, predictions?.days ?? [], states, builtAt),
    directory: context.stamp,
    names: Object.fromEntries(units.map((key) => [key, name(key)])),
  };
  return { facts, input: usable === null ? null : answerInput(usable, facts, builtAt, places) };
}

/**
 * The front page's paragraph. It is there on the open site even where nothing can be said, empty:
 * the running map fills it (app/words.ts), and nothing where there is none.
 */
export function frontAnswer(answer: BuiltAnswer, builtAt: Date): string {
  const { input } = answer;
  const at = (input?.at ?? builtAt).toISOString().replace(/:\d\d\.\d+Z$/u, 'Z');
  const said = input === null ? '' : piecesMarkup(answerFormat.answer(input));
  return `<p data-at=${at}>${said}</p>`;
}

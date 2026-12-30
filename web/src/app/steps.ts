/**
 * The why in plain words (WHY-PLAIN, WHY-V2 Direction A, the build-up), for middle schoolers
 * and parents: under the chance one plain reason (the published part that moved it most); then
 * "Why 22%": the start and one row for each part that moved the chance, each with its amount and
 * a bar on one 0 to 100 scale, "All together" once, and one quiet line for every part that did not
 * move it (ui/ChanceSection.svelte). It never changes a chance: every number is a field of the
 * predictions file's why or of the standing file it names (data/standing.ts), which only a storm
 * day's rows read. Where the standing file is missing or does not match, the rows come from the
 * predictions file alone (the fallback); where neither adds up to the chance, null, and the panel
 * shows no why.
 */

import { chanceFormat } from '../copy-chance';
import type { LevelSide, StepClass, Zones } from '../copy-chance';
import type { BaseDetail, ForecastDetail, ReasonDetail, WhyDetail } from '../data/forecast-detail';
import type { Habit } from '../data/habit';
import { borneOut, recordDay } from '../data/past';
import type { HistoryRow, LocalDate, StandingFile, WatchKind } from '../types/generated';

const plain = chanceFormat.plain;
const { headline, row, build } = plain;

/** One part a joined row adds: its words and its amount. */
export interface PartView {
  readonly label: string;
  readonly number: string;
}

/**
 * One step of the build-up: its amount as said ("45%" for the start, "+12", "−8") and as a
 * number, its title, its plain line (today's sentence for a line row) and, for a joined row, its
 * parts.
 */
export interface WhyRowView {
  readonly key: string;
  readonly number: string;
  readonly points: number;
  readonly title: string;
  readonly text: string;
  /** The one fold, "See each part": each part, then the row's total. Null: no fold. */
  readonly parts: readonly PartView[] | null;
  /** What an outlook line counted, under it, quieter. */
  readonly help?: string;
  /** A 0 row whose published parts are not 0 (they met the bound): it keeps its place. */
  readonly holds?: true;
}

export interface PlainWhyView {
  /** "Why 22%". */
  readonly title: string;
  /** The one plain reason under the chance, or null where none is true to say. */
  readonly headline: string | null;
  /** The start, then each part that moved the chance; they add up to it. */
  readonly rows: readonly WhyRowView[];
  /** The one quiet line for the parts that did not move it, or null. */
  readonly still: string | null;
  /** "All together" and the chance, said once. */
  readonly total: { readonly label: string; readonly number: string };
}

/** Whose standing: a district by its directory position, or a private school by its place in
 * predictions/latest.json's `schools`. */
export type StepsUnit =
  | { readonly kind: 'district'; readonly index: number }
  | { readonly kind: 'school'; readonly index: number };

export interface StepsSource {
  readonly file: StandingFile;
  readonly unit: StepsUnit;
  /** The file's clauses the forecast broke (its `forecast_check`). */
  readonly forecastCheck: readonly string[];
  /** The district's past storm days and the districts' near it (data/habit.ts), where they are
   * known: the counts its own row can show. */
  readonly habit?: Habit | null;
  /** Whether the panel's own block says those counts (ui/HabitCard.svelte): its row leaves them
   * out. */
  readonly told?: boolean;
}

/** The classes in the standing file's order: a unit's `winter` days are in this order. */
export const CLASSES = ['advisory', 'warning', 'cold'] as const;
const CLASS_OF: Readonly<Record<string, StepClass>> = {
  winter_storm_warning: 'warning',
  winter_weather_advisory: 'advisory',
  ice_storm_warning: 'warning',
  blizzard_warning: 'warning',
  extreme_cold_warning: 'cold',
  advisory: 'advisory',
  cold: 'cold',
  lake_snow: 'warning',
  tropical: 'warning',
};

const BORROWED = 1;
const MIXED = 2;
const ONE = 4;

type Row4 = readonly [number, number, number, number];
type Row5 = readonly [number, number, number, number, number];
type Row3 = readonly [number, number, number];
type Row7 = readonly [number, number, number, number, number, number, number];

function rowFor<T extends readonly number[]>(
  rows: readonly T[] | undefined,
  index: number,
): T | null {
  return rows?.find((found) => found[0] === index) ?? null;
}

/** The forecast window's end on the day: 18:00 UTC (as chance.ts says the lines' "by 1 PM"). */
function windowEnd(day: LocalDate): Date {
  return new Date(`${day}T18:00:00Z`);
}

/** What the standing file says of one unit and class (unitOf). */
export interface Unit {
  readonly name: string;
  readonly school: boolean;
  readonly mixed: boolean;
  readonly one: boolean;
  readonly winter: readonly [number, number, number] | null;
  readonly borrowed: boolean;
  readonly region: number;
  /** The limits' points: the district's, the nation's and rounding's, together. */
  readonly held: number;
  readonly record: { closed: number; late: number; of: number } | null;
  readonly sum: { closed: number; of: number };
  /** Its complete record of the class (a state's calendar file, records-mo), or null: its
   * no-school days, how many of those were school at home, its days, and the districts near it
   * (`same100`, their shares with no school on its days, summed, in hundredths). */
  readonly full: { noSchool: number; home: number; of: number; same100: number } | null;
}

/** A complete record's row as a page's past winters read it, or null where it does not add up. */
function fullOf(found: Row7 | null): Unit['full'] {
  if (found === null) return null;
  const [, noSchool, home, , of, same100] = found;
  const whole = [noSchool, home, of, same100].every((n) => Number.isInteger(n) && n >= 0);
  if (!whole || of < 1 || noSchool > of || home > noSchool || same100 > 100 * of) return null;
  return { noSchool, home, of, same100 };
}

/** What the standing file says of one unit and class, or null where it says it wrong. */
export function unitOf(source: StepsSource, klass: StepClass, name: string): Unit | null {
  const { file, unit } = source;
  if (unit.kind === 'district') {
    const i = unit.index;
    const flags = file.flags[i];
    if (flags === undefined || i < 0 || i >= file.winter.length) return null;
    const region = rowFor(file.region[klass] as readonly Row3[], i);
    const held = rowFor(file.held[klass] as readonly Row5[], i);
    const record = rowFor(file.record[klass] as readonly Row4[], i);
    const sum = file.record_sum[klass];
    const full = rowFor(file.record_full?.[klass] as readonly Row7[] | undefined, i);
    return {
      name,
      school: false,
      mixed: (flags & MIXED) !== 0,
      one: (flags & ONE) !== 0,
      winter: file.winter[i] ?? null,
      borrowed: (flags & BORROWED) !== 0,
      region: region?.[1] ?? 0,
      held: held === null ? 0 : held[1] + held[2] + held[3],
      record: record === null ? null : { closed: record[1], late: record[2], of: record[3] },
      sum: { closed: sum[0], of: sum[2] },
      full: fullOf(full),
    };
  }
  const privateFile = file.private;
  const at = privateFile.of[unit.index];
  if (at === undefined || at < 0) return null;
  const found = privateFile.rows[at];
  if (found === undefined) return null;
  const [winter, advisoryRegion] = found as unknown as readonly [
    readonly [number, number, number] | null,
    number,
    number,
  ];
  const held = rowFor(privateFile.held[klass] as readonly Row5[], at);
  const record = rowFor(privateFile.record[klass] as readonly Row4[], unit.index);
  const sum = privateFile.record_sum[klass];
  return {
    name,
    school: true,
    mixed: false,
    one: true,
    winter,
    borrowed: true,
    region: klass === 'advisory' ? advisoryRegion : 0,
    held: held === null ? 0 : held[1] + held[2] + held[3],
    record: record === null ? null : { closed: record[1], late: record[2], of: record[3] },
    sum: { closed: sum[0], of: sum[2] },
    full: null,
  };
}

export interface StepsInput {
  readonly detail: ForecastDetail;
  readonly chance: number;
  readonly day: LocalDate;
  /** The district's short name, or the private school's own. */
  readonly district: string;
  readonly zones: Zones;
  /** The district's state ("KY"), or null where it is not known. */
  readonly state: string | null;
  /** The standing file and whose it is; null where it is not read or does not match. */
  readonly source: StepsSource | null;
  /** Whether a standing file could say more of the day than `source` does: it is not read (yet), so
   * what the day's start holds of the district's own past is not known. */
  readonly unread?: boolean;
  /** Each of the why's lines in plain words (chanceFormat.plain.line), in its order (null: one
   * it cannot say). */
  readonly lines: readonly (string | null)[];
  /** What each outlook line counted, by its place in the lines. */
  readonly helps?: readonly (string | undefined)[];
  /** The reader's clock: a time of the forecast names its day while it is a day off or more ("by
   * 1 PM Tue", "At 7 AM Tuesday"). Not given, its time alone. */
  readonly now?: Date;
  /** 7 AM on `day` on the school's clock, the hour the cold is read at. */
  readonly seven?: Date;
  /**
   * Which way the line right above the headline says the chance moved ("Up from 15% yesterday",
   * chance.ts movedView), or null where the panel shows no such line. The headline never says the
   * other way under it.
   */
  readonly moved?: 'up' | 'down' | 'same' | null;
}

/** Whether the moved line shown says the other way than a part that takes the chance `up`. */
function against(input: StepsInput, up: boolean): boolean {
  return input.moved === (up ? 'down' : 'up');
}

/** The why in plain words, or null where neither the full rows nor the fallback add up. */
export function stepsView(input: StepsInput): PlainWhyView | null {
  const percent = Math.round(input.chance * 100);
  const why = input.detail.why;
  if (why === null || percent < 1 || percent > 99) return null;
  const total = why.base.points + why.reasons.reduce((sum, reason) => sum + reason.points, 0);
  if (total !== percent) return null;
  const step = why.reasons.at(-1);
  if (step?.kind === 'trial') {
    try {
      const view = trialView(input, step, percent);
      return view !== null && adds(view, percent) ? view : null;
    } catch {
      return null;
    }
  }
  const attempts = [
    () =>
      why.base.kind === 'class'
        ? classView(input)
        : why.base.kind === 'state_level'
          ? levelView(input)
          : why.base.kind === 'cold_start'
            ? coldView(input, why.base)
            : why.base.kind === 'cold_morning'
              ? coldMorningView(input, why.base)
              : ordinaryView(input),
    () => (why.base.kind === 'class' ? fallbackView(input) : null),
  ];
  for (const attempt of attempts) {
    try {
      const view = attempt();
      if (view !== null && adds(view, percent)) return view;
    } catch {
      // A number the words refuse: the next way, or no why rather than a wrong one.
    }
  }
  return null;
}

/**
 * A storm-class day the test step moved (stage 2, DESIGN2 5.1): the rows of the chance without
 * the step (every forecast row and its "does not change" sentence as they are), then the step's
 * row after every other one, so the rows still add up to the chance shown. The step is never a
 * headline pick: where it moved the chance most, the headline says the parts add up. A state's
 * own record of an alert day takes the step as a class day does.
 */
function trialView(
  input: StepsInput,
  step: Extract<ReasonDetail, { kind: 'trial' }>,
  percent: number,
): PlainWhyView | null {
  const why = input.detail.why;
  if (why === null) return null;
  const base = why.base;
  const alertDay =
    base.kind === 'class' ||
    base.kind === 'state_level' ||
    ((base.kind === 'state_record' || base.kind === 'after_high') &&
      (base.alert ?? base.weather ?? null) !== null);
  if (!alertDay) return null;
  const reasons = why.reasons.slice(0, -1);
  const a = percent - step.points;
  if (a < 1 || a > 99) return null;
  const text = input.lines[reasons.length] ?? null;
  if (text === null) return null;
  const without: StepsInput = {
    ...input,
    chance: a / 100,
    detail: { ...input.detail, why: { ...why, reasons } },
    lines: input.lines.slice(0, reasons.length),
    ...(input.helps === undefined ? {} : { helps: input.helps.slice(0, reasons.length) }),
  };
  const view = stepsView(without);
  if (view === null) return null;
  const trialRow: WhyRowView = {
    key: 'trial',
    number: plain.rowPoints(step.points),
    points: step.points,
    title: build.lineTitle('trial'),
    text,
    parts: null,
  };
  const day = classDayOf(input);
  const most = view.rows.slice(1).every((one) => Math.abs(one.points) < Math.abs(step.points));
  return {
    ...view,
    title: plain.why(percent),
    headline:
      most && day !== null ? headline.parts(day.named, day.dayWord, day.over) : view.headline,
    rows: [...view.rows, trialRow],
    total: { label: build.total, number: `${String(percent)}%` },
  };
}

/** The rows' amounts add to the chance, each row's number says its points, and the total says
 * the chance once. */
function adds(view: PlainWhyView, percent: number): boolean {
  const sum = view.rows.reduce((acc, one) => acc + amountOf(one.number), 0);
  if (sum !== percent) return false;
  if (!view.rows.every((one) => amountOf(one.number) === one.points)) return false;
  return view.total.number === `${String(percent)}%` && view.rows[0]?.key === 'start';
}

/** A row's amount as a number: "45%" 45, "−8" -8, "0" 0. */
export function amountOf(label: string): number {
  return Number(label.replace('%', '').replace('−', '-').replace('+', ''));
}

/**
 * The view from its rows: every row that moved the chance, or whose parts did, keeps its place;
 * a 0 row's sentence goes to the quiet line, after `still` (the folded place and snow).
 */
/** A row that moved the chance, or whose parts did: it keeps its place on the panel. */
function moves(one: WhyRowView): boolean {
  return (
    one.points !== 0 ||
    one.holds === true ||
    (one.parts ?? []).some((part) => amountOf(part.number) !== 0)
  );
}

function finish(
  percent: number,
  headlineText: string | null,
  rows: readonly WhyRowView[],
  still: string | null,
): PlainWhyView {
  const moved = (one: WhyRowView): boolean => one.key === 'start' || moves(one);
  const quiet = [
    still,
    ...rows.filter((one) => !moved(one) && one.text !== '').map((one) => one.text),
  ].filter((text): text is string => text !== null);
  return {
    title: plain.why(percent),
    headline: headlineText,
    rows: rows.filter(moved),
    still: quiet.length === 0 ? null : quiet.join(' '),
    total: { label: build.total, number: `${String(percent)}%` },
  };
}

/** A line the plain rows do not word themselves: said open, or today's sentence. */
function lineRow(input: StepsInput, reason: ReasonDetail, k: number, unitName: string): WhyRowView {
  if (reason.kind === 'said_open') {
    return {
      key: 'said-open',
      number: plain.rowPoints(reason.points),
      points: reason.points,
      title: build.saidOpenTitle(unitName),
      text: build.saidOpenLine,
      parts: null,
    };
  }
  const text = input.lines[k] ?? null;
  if (text === null) throw new RangeError('steps: a line the words cannot say');
  const help = input.helps?.[k];
  return {
    key: `line-${String(k)}-${reason.kind}`,
    number: plain.rowPoints(reason.points),
    points: reason.points,
    title: build.lineTitle(reason.kind),
    text,
    parts: null,
    ...(help === undefined ? {} : { help }),
  };
}

// The storm-class day ----------------------------------------------------------------------

interface ClassDay {
  readonly named: string;
  /** Its alert is over (`alertOver`): said as it was, never as out. */
  readonly over: boolean;
  readonly klass: StepClass;
  readonly school: boolean;
  readonly dayWord: string;
  readonly end: string;
  /** What its 7 AM names while today's is still to come: " Thursday" in a line, or nothing. */
  readonly on: string;
  /** The same in a row's title: " Thu", or nothing. */
  readonly onShort: string;
}

function classDayOf(input: StepsInput): ClassDay | null {
  const base = input.detail.why?.base;
  if (base?.kind !== 'class') return null;
  const named = base.alert ?? base.weather ?? null;
  return named === null ? null : dayOf(input, named, base.of === 'private_schools');
}

/** The words of a day of this alert (or weather), or null for one with no storm class. */
function dayOf(input: StepsInput, named: string, school: boolean): ClassDay | null {
  const klass = CLASS_OF[named];
  if (klass === undefined) return null;
  const { zones } = input;
  const end = windowEnd(input.day);
  const now = input.now ?? end;
  const seven = input.seven ?? now;
  return {
    named,
    over: input.detail.why?.alertOver === true,
    klass,
    school,
    dayWord: chanceFormat.weekday(input.day),
    end: `${plain.clock(end, zones)}${plain.ahead(end, now, zones, true)}`,
    on: plain.ahead(seven, now, zones),
    onShort: plain.ahead(seven, now, zones, true),
  };
}

/** The usual snow for a district and kind, as the standing file gives it (inches). */
export interface Usual {
  readonly u: number;
  readonly b: number | null;
}

export function usualOf(file: StandingFile, klass: StepClass, i: number): Usual | null {
  if (klass === 'cold') return null;
  const usual = file.usual[klass][i];
  if (usual === undefined || usual === null) return null;
  const alone = file.alone[klass][i] ?? null;
  return { u: usual / 100, b: alone === null ? null : alone / 100 };
}

/** The forecast's published parts, which the headline may pick. */
interface ForecastParts {
  readonly snow: number;
  readonly ice: number;
  readonly cold: number;
  readonly saidOpen: number;
}

/** The headline's candidates, in the order ties go: the district's own past only where it moved the
 * chance more than any other (pastReason says when it is named). */
const PICKS = ['standing', 'region', 'held', 'snow', 'ice', 'cold', 'history', 'saidOpen'] as const;
type Pick = (typeof PICKS)[number];

/** The published part that moved the chance most, up or down; null where every one is 0. The
 * word that school is on always leaves 1%, so it is the reason whatever else moved more. */
export function pickOf(parts: Readonly<Record<Pick, number>>): Pick | null {
  if (parts.saidOpen !== 0) return 'saidOpen';
  let pick: Pick | null = null;
  for (const key of PICKS) {
    if (parts[key] !== 0 && (pick === null || Math.abs(parts[key]) > Math.abs(parts[pick]))) {
      pick = key;
    }
  }
  return pick;
}

/** "That sets this chance." only when the start is the whole chance: every row after it is 0,
 * its fold too (LR-V2); else the parts below add up to it. */
function startOrParts(after: readonly WhyRowView[], day: ClassDay): string {
  return (after.some(moves) ? headline.parts : headline.start)(day.named, day.dayWord, day.over);
}

// What the district did before -------------------------------------------------------------

/** The standing file's row of what a district's own past storm days add, or null for none. */
export function pastRow(source: StepsSource | null): HistoryRow | null {
  if (source?.unit.kind !== 'district') return null;
  return rowFor(source.file.history, source.unit.index);
}

/**
 * What the district's own past storm days add to the day's start, in points that are already in it
 * (pipeline `own_part`); 0 where nothing is. A day of a state's own record has them by its alert
 * and whether it comes right after a day off; a class day by its start less the one the file gives
 * without them, as it does not say whether it comes right after one, nor whether it is one that
 * its state's record leaves out. A start that is neither throws: no row rather than a wrong one.
 */
function pastPoints(input: StepsInput): number {
  const found = pastRow(input.source);
  const base = input.detail.why?.base;
  if (found === null || base === undefined) return 0;
  if (base.kind !== 'class' && base.kind !== 'state_record' && base.kind !== 'state_level') {
    return 0;
  }
  const named = base.alert ?? base.weather ?? null;
  const klass = named === null ? undefined : CLASS_OF[named];
  if (klass === undefined || klass === 'cold' || named === 'tropical') return 0;
  const [, light, lightAfter, storm, stormAfter, other, otherAfter, lightStart, stormStart] = found;
  if (base.kind === 'class') {
    const points = base.points - (klass === 'advisory' ? lightStart : stormStart);
    const known =
      klass === 'advisory' ? [light, lightAfter] : [storm, stormAfter, other, otherAfter];
    if (points !== 0 && !known.includes(points)) throw new RangeError('steps: not its own start');
    return points;
  }
  // The day after's own number holds the day up: nothing of the district's is in it.
  if (base.floor === 'day_after') return 0;
  const own =
    klass === 'advisory' || base.floor === 'advisory'
      ? [light, lightAfter]
      : named === 'winter_storm_warning'
        ? [storm, stormAfter]
        : [other, otherAfter];
  const points = own[base.after === true ? 1 : 0] ?? 0;
  // An advisory day's number that holds a warning day up is never lowered by the district's past.
  return base.floor === 'advisory' ? Math.max(0, points) : points;
}

/** Its counts, where they are known and bear out the way its past moved the chance: the same rule
 * as the block's words for it (data/past.ts SHOWS). */
function shownPast(source: StepsSource | null, up: boolean): Habit | null {
  const found = source?.habit ?? null;
  return found !== null && borneOut(up ? 4 : 2, found.days, found.none, found.near) ? found : null;
}

/** What its row says under its title. Where the panel's block says the counts (`told`), nothing
 * where they bear the move out; else (it closes about as much as those nearby, or a storm of this
 * winter took its number past what the block still says) that it is worked out storm by storm. With
 * no block: the counts where they bear the move out, else what the past is held against. */
function pastText(source: StepsSource | null, up: boolean): string {
  const shown = shownPast(source, up);
  if (source?.told === true && (source.habit ?? null) !== null)
    return shown === null ? build.historyLine(up, true) : '';
  return shown === null
    ? build.historyLine(up, false)
    : build.historyCounts(shown.none, shown.days, shown.home, shown.near);
}

/** Its row, right after how often the alerts come here; none where it moved nothing. */
function pastRows(input: StepsInput, points: number, d: string): WhyRowView[] {
  if (points === 0) return [];
  return [
    {
      key: 'history',
      number: plain.rowPoints(points),
      points,
      title: build.historyTitle(d),
      text: pastText(input.source, points > 0),
      parts: null,
    },
  ];
}

/** The fewest points of the district's own past that a headline names. */
const LEADS = 3;

/** The headline of a day the district's own past moved more than any row beside it (`others`) and
 * by LEADS points, where the counts bear it out; else null: the alert keeps the headline. */
function pastReason(
  input: StepsInput,
  points: number,
  d: string,
  others: readonly WhyRowView[],
): string | null {
  const size = Math.abs(points);
  const up = points > 0;
  if (size < LEADS || others.some((one) => Math.abs(one.points) >= size)) return null;
  return shownPast(input.source, up) === null ? null : headline.history(d, up, against(input, up));
}

function classView(input: StepsInput): PlainWhyView | null {
  const day = classDayOf(input);
  const source = input.source;
  const why = input.detail.why;
  if (day === null || source === null || why === null) return null;
  if (day.school !== (source.unit.kind === 'school')) return null;
  const { klass, named } = day;
  const unit = unitOf(source, klass, input.district);
  if (unit === null) return null;
  const file = source.file;
  const level = file.levels[klass];
  const ref = file.ref[klass];
  const past = pastPoints(input);
  const standing = why.base.points - level.now - unit.region - unit.held - past;
  const days = unit.winter === null ? null : (unit.winter[CLASSES.indexOf(klass)] ?? null);
  if (days === null && standing !== 0) return null;
  if (unit.region !== 0 && klass !== 'advisory') return null;
  const percent = Math.round(input.chance * 100);
  const d = unit.name;

  // The forecast and the lines after it.
  const usual = source.unit.kind === 'district' ? usualOf(file, klass, source.unit.index) : null;
  const forecast = forecastRows(input, day, unit, usual);
  if (forecast === null) return null;

  // The place part's side: the district's days against the typical's as said (neither when
  // they read the same), and whether the part's sign agrees with it.
  const placeAgrees =
    days !== null &&
    plain.perWinter(days) !== plain.perWinter(ref) &&
    (days > ref ? standing < 0 : standing > 0);

  // The headline: the biggest published part after the start, up or down.
  const parts = {
    standing,
    region: unit.region,
    held: unit.held,
    history: past,
    ...forecast.parts,
  };
  const pick = pickOf(parts);
  let reason: string;
  switch (pick) {
    case null:
      // No part pickOf weighs moved it; a line it does not weigh (timing, hours of snow, when the
      // snow ends, sun) still may, and then the start is not the whole chance (LR-V2).
      reason = startOrParts(forecast.rows, day);
      break;
    case 'standing': {
      // "More than a typical district" follows the district's days against the typical's, as
      // the place row says them, and only where the part's sign agrees with that side.
      const more = days !== null && days > ref;
      reason = !placeAgrees
        ? headline.parts(named, day.dayWord, day.over)
        : unit.school || unit.borrowed
          ? more
            ? headline.moreCounty(klass)
            : headline.fewerCounty(klass)
          : more
            ? headline.moreOwn(d, klass)
            : headline.fewerOwn(d, klass);
      break;
    }
    case 'region':
      reason = headline.region(klass, unit.region > 0, against(input, unit.region > 0));
      break;
    case 'held':
      reason = headline.held(unit.held > 0);
      break;
    case 'snow':
      // "More snow than usual" only where the amounts as shown say so (LR-V5).
      reason = forecast.snowSide
        ? headline.snow(parts.snow > 0, against(input, parts.snow > 0))
        : headline.parts(named, day.dayWord, day.over);
      break;
    case 'ice':
      reason = headline.ice(against(input, true));
      break;
    case 'cold':
      reason = headline.cold(day.on, against(input, true));
      break;
    case 'history':
      reason =
        pastReason(input, past, d, forecast.rows) ?? headline.parts(named, day.dayWord, day.over);
      break;
    case 'saidOpen':
      reason = headline.saidOpen(d);
      break;
  }

  // An alert that is over is said to be: by the headline where it names the alert, else here.
  const saidOver = saysOver(reason, day);
  const rows: WhyRowView[] = [
    {
      key: 'start',
      number: plain.startLabel(level.now),
      points: level.now,
      title: build.startTitle(named),
      text: [
        day.over && !saidOver ? row.startOver(level.now) : build.startLine(klass, level.now),
        ...(level.prior !== level.now ? [row.startMoved(level.prior)] : []),
      ].join(' '),
      parts: null,
    },
  ];

  // The place (COPY-RULES 1): how often these alerts come, its part of the country and the
  // limits, each its own row only where it moved the chance, so each title agrees with its sign.
  if (standing !== 0 && days !== null) {
    // The title by the district's days against the typical's as said (neither side when they
    // read the same); "Districts that get more of these alerts ..." only where the part's sign
    // agrees with that side, and not when the hero says why already.
    const more = days > ref;
    const said: string[] = [];
    if (unit.school) said.push(row.placeCountyPrivate);
    else if (unit.borrowed) said.push(row.placeCountyWhy(d));
    said.push(build.placeCount(days, ref));
    if (pick !== 'standing' && placeAgrees) said.push(more ? row.placeMore : row.placeFewer);
    rows.push({
      key: 'place',
      number: plain.rowPoints(standing),
      points: standing,
      title: build.placeTitle(klass, more, days, ref),
      text: said.join(' '),
      parts: null,
    });
  }
  rows.push(...pastRows(input, past, d));
  if (unit.region !== 0) {
    rows.push({
      key: 'region',
      number: plain.rowPoints(unit.region),
      points: unit.region,
      title: build.regionTitle,
      text: row.placeRegion(unit.region < 0, null),
      parts: null,
    });
  }
  if (unit.held !== 0) {
    rows.push({
      key: 'held',
      number: plain.rowPoints(unit.held),
      points: unit.held,
      title: build.heldTitle(unit.held > 0),
      text: build.heldLine(unit.held > 0),
      parts: null,
    });
  }
  rows.push(...forecast.rows);

  // What did not move it, in one quiet line: how often these alerts come (where it is known:
  // where it is not, the start row's alert alone, never that it is not known), and the snow.
  const placeQuiet = standing === 0 && days !== null;
  const still = [quietOf(forecast, klass, placeQuiet)].filter(
    (text): text is string => text !== null,
  );
  return finish(percent, reason, rows, still.length === 0 ? null : still.join(' '));
}

/** The forecast's rows, its parts, and what a folded snow row leaves to the quiet line: the
 * snow's form and the ice or cold that joined it. */
interface ForecastRows {
  readonly rows: WhyRowView[];
  readonly parts: ForecastParts;
  readonly still: 'usual' | 'plain' | null;
  readonly joined: 'ice' | 'cold' | 'both' | null;
  /** The folded snow row carried the cap's sentence, which the quiet line keeps after it. */
  readonly capped?: true;
  /** The snow's words may say more or less than usual: the amounts as shown agree (LR-V5). */
  readonly snowSide: boolean;
}

/** The quiet line's forecast part: what did not move the chance, then the cap where it held. */
function quietOf(forecast: ForecastRows, k: StepClass, place: boolean): string | null {
  const said = build.still(k, place, forecast.still, forecast.joined);
  return forecast.capped === true && said !== null ? `${said} ${row.capped}` : said;
}

/** The forecast's rows (WHY-PLAIN 3d.3 to 3d.7) and its parts, or null to fall back. */
function forecastRows(
  input: StepsInput,
  day: ClassDay,
  unit: Unit | null,
  usual: Usual | null,
): ForecastRows | null {
  const why = input.detail.why;
  if (why === null) return null;
  const reasons = why.reasons;
  const read = why.read ?? null;
  const d = unit?.name ?? input.district;
  const parts = forecastParts(reasons);
  // A forecast that is not in the chance: a 0 row, which the quiet line says (finish).
  const notIn = (text: string): ForecastRows => ({
    rows: [{ key: 'forecast', number: '0', points: 0, title: '', text, parts: null }],
    parts,
    still: null,
    joined: null,
    snowSide: true,
  });
  const lines = (): ForecastRows => ({
    rows: reasons.map((reason, k) => lineRow(input, reason, k, d)),
    parts,
    still: null,
    joined: null,
    snowSide: true,
  });
  if (day.school) return reasons.length === 0 ? notIn(row.privateDay) : lines();
  if (reasons.length === 0) {
    if (day.klass === 'cold') return notIn(row.coldDay);
    if (day.named === 'blizzard_warning') return notIn(row.blizzard);
    if (day.named === 'tropical') return notIn(row.tropical);
  }
  // No forecast fields: the file says nothing of the forecast, so no row claims one.
  if (read === null) return lines();
  if (read.fc !== null) {
    // fc 6, the bus hour timing: today's sentence for each line, in its place.
    if (reasons.length > 0) return lines();
    switch (read.fc) {
      case 0:
        return notIn(row.wait);
      case 1:
      case 7:
        return notIn(row.offAll);
      case 2:
      case 3:
        return notIn(row.unread);
      case 4:
      case 5:
        return notIn(row.limit);
      case 8:
      case 9:
        return notIn(row.noPast);
      default:
        return null;
    }
  }
  if (read.snow === null) return null;
  const has = (kind: ReasonDetail['kind']): boolean =>
    reasons.some((reason) => reason.kind === kind);
  const snowLine = has('snow_total');
  const iceLine = has('ice');
  const coldLine = has('wind_chill');
  if (iceLine && read.ice === null) return null;
  if (coldLine && read.feels === null) return null;
  const held = read.held;
  const bound = held === 'low' || held === 'floor';
  // Joining (3d.3): at "low" or "floor" the ice and cold always join the snow; otherwise ice
  // joins only when snow, ice and cold are all published, and a part under 1% always joins.
  // A row is named for what moved the chance (LR-V6): when the snow moved nothing, an ice or
  // cold part that did gets its own row, and the snow folds with only the 0 parts that joined it.
  const alone = (part: number): boolean => parts.snow === 0 && part !== 0;
  const iceJoins =
    read.ice !== null && (bound || !iceLine || (snowLine && coldLine)) && !alone(parts.ice);
  const coldJoins = read.feels !== null && (bound || !coldLine) && !alone(parts.cold);
  const s = Math.floor(read.snow * 10 + 1e-9) / 10;
  const ice = read.ice === null || read.ice === 0 ? null : String(Number(read.ice.toFixed(2)));
  const set = (kind: 'ice' | 'cold'): string[] =>
    unit === null || unit.school || unit.one
      ? []
      : unit.mixed
        ? [row.half(d, kind), row.mainOnly]
        : [row.half(d, kind)];

  // The snow row, with what joins it: the gap to the usual first (WHY-V2 2), where its side
  // agrees with the part's sign; else today's usual and its sentence.
  const snowAmount = parts.snow + (iceJoins ? parts.ice : 0) + (coldJoins ? parts.cold : 0);
  // The snow and the usual in tenths as the panel shows them (LR-V5): "more" only where the
  // shown snow is over the shown usual, "less" only where it is under; where they read equal or
  // the other way, the usual's equal form or the part's sign alone, never a comparison.
  const shown = Math.round(s * 10);
  const shownUsual = usual === null ? null : Math.round(usual.u * 10);
  const snowSide =
    shownUsual === null ||
    parts.snow === 0 ||
    (parts.snow > 0 ? shown > shownUsual : shown < shownUsual);
  const about = shownUsual !== null && Math.abs(shown - shownUsual) < 5;
  const snowSaid: string[] = [];
  if (usual !== null) {
    if (parts.snow === 0)
      snowSaid.push(row.usual(usual.u, usual.b), about ? row.same : row.snowSmall);
    else if (snowSide) snowSaid.push(build.snowGap(s, usual.u));
    else {
      if (shown === shownUsual) snowSaid.push(build.snowGap(s, usual.u));
      snowSaid.push(row.snowMoves(parts.snow > 0));
    }
  } else if (parts.snow !== 0) {
    snowSaid.push(headline.snow(parts.snow > 0, against(input, parts.snow > 0)));
  }
  // The title's "About" says the snow is the middle of its schools' (COPY-RULES 2).
  if (unit !== null && !unit.school && !unit.one && unit.mixed) snowSaid.push(row.mainOnly);
  if (held === 'low') {
    if (iceJoins) snowSaid.push(row.iceJoined(ice));
    if (coldJoins) snowSaid.push(row.coldLine(read.feels, day.on));
    snowSaid.push(iceJoins || coldJoins ? row.lowNoChange(iceJoins, coldJoins) : row.low);
  } else {
    // The snow's own sentences first, then the ice and the cold that joined it, each with its
    // own sentence after it.
    if (held === 'floor') snowSaid.push(row.floorSnow);
    if (held === 'high') snowSaid.push(row.high);
    if (iceJoins) snowSaid.push(row.iceJoined(ice), parts.ice === 0 ? row.iceSmall : row.iceAdds);
    if (coldJoins) {
      snowSaid.push(
        row.coldLine(read.feels, day.on),
        parts.cold === 0 ? row.coldSmall : row.coldAdds,
      );
    }
  }
  // At "low" the row shows only its total: no part is said to add (lead ruling 2).
  const joinedParts: PartView[] = [];
  if (held !== 'low') {
    if (iceJoins && parts.ice !== 0) {
      joinedParts.push({ label: plain.part.ice, number: plain.rowPoints(parts.ice) });
    }
    if (coldJoins && parts.cold !== 0) {
      joinedParts.push({ label: plain.part.cold, number: plain.rowPoints(parts.cold) });
    }
  }
  const rows: WhyRowView[] = [
    {
      key: 'snow',
      number: plain.rowPoints(snowAmount),
      points: snowAmount,
      title: build.snowTitle(s, day.end),
      text: snowSaid.join(' '),
      parts:
        joinedParts.length > 0
          ? [
              { label: plain.part.snow, number: plain.rowPoints(parts.snow) },
              ...joinedParts,
              { label: plain.part.sum, number: plain.rowPoints(snowAmount) },
            ]
          : null,
    },
  ];
  if (!iceJoins && iceLine) {
    rows.push({
      key: 'ice',
      number: plain.rowPoints(parts.ice),
      points: parts.ice,
      title: build.iceTitle(ice, day.end),
      text: [...set('ice'), row.iceAdds].join(' '),
      parts: null,
    });
  }
  if (!coldJoins && coldLine && read.feels !== null) {
    rows.push({
      key: 'cold',
      number: plain.rowPoints(parts.cold),
      points: parts.cold,
      title: build.coldTitle(day.onShort),
      text: [row.coldLine(read.feels, day.on), ...set('cold'), row.coldRow].join(' '),
      parts: null,
    });
  }
  // The cap's sentence goes on the last amount row; a snow row that carries it and folds leaves
  // it to the quiet line, after what did not move the chance.
  const capsSnow = held === 'cap' && rows.length === 1;
  if (held === 'cap') {
    const last = rows.at(-1);
    if (last !== undefined) {
      rows[rows.length - 1] = { ...last, text: `${last.text} ${row.capped}` };
    }
  }
  // The lines that are not the forecast's amounts, in their order: said open, then the rest.
  reasons.forEach((reason, k) => {
    if (reason.kind === 'snow_total' || reason.kind === 'ice' || reason.kind === 'wind_chill') {
      return;
    }
    rows.push(lineRow(input, reason, k, d));
  });
  // A snow row that moved nothing, with no published part that did, folds into the quiet line,
  // which names the ice and cold that joined it too (COPY-RULES 1: every 0 part checked is
  // named). Published parts that met the bound at 0 keep their row (COPY-RULES 5).
  const snowRow = rows[0];
  const published =
    parts.snow !== 0 || (iceJoins && parts.ice !== 0) || (coldJoins && parts.cold !== 0);
  if (snowRow !== undefined && snowAmount === 0 && published) rows[0] = { ...snowRow, holds: true };
  else if (snowRow !== undefined && snowAmount === 0 && snowRow.parts === null) {
    rows.shift();
    const joined = iceJoins ? (coldJoins ? 'both' : 'ice') : coldJoins ? 'cold' : null;
    return {
      rows,
      parts,
      still: about ? 'usual' : 'plain',
      joined,
      ...(capsSnow ? { capped: true as const } : {}),
      snowSide,
    };
  }
  return { rows, parts, still: null, joined: null, snowSide };
}

/** The storm-class day from the predictions file alone (no standing file, or one that does not
 * match): the start as published, then the forecast's rows. */
function fallbackView(input: StepsInput): PlainWhyView | null {
  const day = classDayOf(input);
  const why = input.detail.why;
  if (day === null || why?.base.kind !== 'class') return null;
  const base = why.base;
  const d = input.district;
  const percent = Math.round(input.chance * 100);
  const standing =
    base.standing === 'more'
      ? day.school
        ? headline.moreCounty(day.klass)
        : headline.moreOwn(d, day.klass)
      : base.standing === 'fewer'
        ? day.school
          ? headline.fewerCounty(day.klass)
          : headline.fewerOwn(d, day.klass)
        : null;
  const rows: WhyRowView[] = [
    {
      key: 'start',
      number: plain.startLabel(base.points),
      points: base.points,
      title: build.startTitle(day.named),
      text: joined(
        row.fallbackStart(
          day.named,
          day.dayWord,
          day.school ? 'this school' : d,
          base.points,
          day.over,
        ),
        standing,
      ),
      parts: null,
    },
  ];
  const forecast = forecastRows(input, day, null, null);
  if (forecast === null) return null;
  rows.push(...forecast.rows);
  const reason = partsReason(input, day, d, forecast.parts, 0, forecast.rows);
  return finish(percent, reason, rows, quietOf(forecast, day.klass, false));
}

/** The headline of a day whose place is not weighed: the forecast's part that moved it most, or the
 * district's own past (`past`), else its alert. `after`: every row the start has after it. */
function partsReason(
  input: StepsInput,
  day: ClassDay,
  d: string,
  forecast: ForecastParts,
  past: number,
  after: readonly WhyRowView[],
): string {
  const { snow } = forecast;
  switch (pickOf({ standing: 0, region: 0, held: 0, history: past, ...forecast })) {
    case 'snow':
      return headline.snow(snow > 0, against(input, snow > 0));
    case 'ice':
      return headline.ice(against(input, true));
    case 'cold':
      return headline.cold(day.on, against(input, true));
    case 'history':
      return (
        pastReason(
          input,
          past,
          d,
          after.filter((one) => one.key !== 'history'),
        ) ?? headline.parts(day.named, day.dayWord, day.over)
      );
    case 'saidOpen':
      return headline.saidOpen(d);
    default:
      return startOrParts(after, day);
  }
}

/** The forecast's published parts of a day's lines. */
function forecastParts(reasons: readonly ReasonDetail[]): ForecastParts {
  const sumOf = (kind: ReasonDetail['kind']): number =>
    reasons.reduce((sum, reason) => sum + (reason.kind === kind ? reason.points : 0), 0);
  return {
    snow: sumOf('snow_total'),
    ice: sumOf('ice'),
    cold: sumOf('wind_chill'),
    saidOpen: sumOf('said_open'),
  };
}

// The alert day of a state's own record ------------------------------------------------------

/**
 * An alert day whose start the standing file is needed to tell apart and is not read: the start as
 * published, with no word on where it comes from, then its lines.
 */
function unreadView(input: StepsInput, named: string): PlainWhyView | null {
  const why = input.detail.why;
  const day = dayOf(input, named, false);
  if (day === null || why === null) return null;
  const d = input.district;
  const start = why.base.points;
  const lines = why.reasons.map((line, k) => lineRow(input, line, k, d));
  const rows: WhyRowView[] = [
    {
      key: 'start',
      number: plain.startLabel(start),
      points: start,
      title: build.startTitle(named),
      text: row.fallbackStart(named, day.dayWord, d, start, day.over),
      parts: null,
    },
    ...lines,
  ];
  const reason = partsReason(input, day, d, forecastParts(why.reasons), 0, lines);
  return finish(Math.round(input.chance * 100), reason, rows, null);
}

/**
 * An alert day of a state other than Missouri that starts from its own school records: how its days
 * like this compare with most states', by its start against the storm class's level; then the
 * district's own past, then the forecast's lines. Never a count of its days, which the number is not.
 */
function levelView(input: StepsInput): PlainWhyView | null {
  const why = input.detail.why;
  const base = why?.base;
  if (why === null || base?.kind !== 'state_level') return null;
  const named = base.alert ?? base.weather ?? null;
  const day = named === null ? null : dayOf(input, named, false);
  if (named === null || day === null) return null;
  const { source } = input;
  if (source?.unit.kind !== 'district') return unreadView(input, named);
  const d = input.district;
  const past = pastPoints(input);
  const start = base.points - past;
  const floor = base.floor === 'advisory';
  const most = source.file.levels[floor ? 'advisory' : day.klass].now;
  const side: LevelSide = start > most ? 'more' : start < most ? 'fewer' : 'same';
  const after = [
    ...pastRows(input, past, d),
    ...why.reasons.map((line, k) => lineRow(input, line, k, d)),
  ];
  const reason = partsReason(input, day, d, forecastParts(why.reasons), past, after);
  const rows: WhyRowView[] = [
    {
      key: 'start',
      number: plain.startLabel(start),
      points: start,
      title: build.startTitle(named),
      text: row.ordLevel(base.state, side, start, floor, day.over && !saysOver(reason, day)),
      parts: null,
    },
    ...after,
  ];
  return finish(Math.round(input.chance * 100), reason, rows, null);
}

/** Whether the headline says itself that the day's alert is over: where it names the alert. */
function saysOver(reason: string, day: ClassDay): boolean {
  return [headline.start, headline.parts].some(
    (say) => reason === say(day.named, day.dayWord, true),
  );
}

// The extreme cold warning day --------------------------------------------------------------

/**
 * An extreme cold warning day (docs/predict.md, "Where an extreme cold warning day starts"): one
 * start, which how often such days come here sets, with the days before and the feel at 7 AM in it.
 * No row of the forecast's stands beside it but the word that school is on, so the start is the
 * chance. How often they come is from the standing file; without it the row says the rest.
 */
function coldView(
  input: StepsInput,
  base: Extract<BaseDetail, { kind: 'cold_start' }>,
): PlainWhyView | null {
  const why = input.detail.why;
  if (why === null) return null;
  const percent = Math.round(input.chance * 100);
  const d = input.district;
  const source = input.source;
  const unit = source === null ? null : unitOf(source, 'cold', d);
  const was = why.alertOver === true ? chanceFormat.weekday(input.day) : null;
  const saidOpen = why.reasons.some((line) => line.kind === 'said_open');
  return finish(
    percent,
    saidOpen ? headline.saidOpen(d) : headline.coldStart(input.day, base, was),
    [
      {
        key: 'start',
        number: plain.startLabel(base.points),
        points: base.points,
        title: build.startTitle('cold'),
        text: row.coldStart(base, {
          days: unit?.winter?.[CLASSES.indexOf('cold')] ?? null,
          county: unit?.school === true ? 'school' : unit?.borrowed === true ? 'district' : null,
          d,
        }),
        parts: null,
      },
      ...why.reasons.map((line, k) => lineRow(input, line, k, d)),
    ],
    build.coldStill,
  );
}

/**
 * A very cold morning with no cold warning out (docs/predict.md, "A very cold morning with no
 * warning"): one start, over what every other rule gives the day. The line of a watch, or of an
 * alert that starts too late, stands first, as on an ordinary day.
 */
function coldMorningView(
  input: StepsInput,
  base: Extract<BaseDetail, { kind: 'cold_morning' }>,
): PlainWhyView | null {
  const why = input.detail.why;
  if (why === null || why.reasons.length > 0) return null;
  const from = why.alertFrom;
  const weekday = chanceFormat.weekday(input.day);
  const beside =
    from !== undefined
      ? headline.late(from.alert, from.at, input.now ?? null, input.zones)
      : why.watch === undefined
        ? null
        : headline.watch(why.watch.alert, weekday, 'can');
  return finish(
    Math.round(input.chance * 100),
    headline.coldMorning(input.day, base, {
      beside,
      other: why.alertOut === true || from !== undefined,
      rose: input.moved === 'up',
      was: why.alertOver === true ? weekday : null,
    }),
    [
      {
        key: 'start',
        number: plain.startLabel(base.points),
        points: base.points,
        title: build.startColdMorning,
        text: row.coldMorning(input.day, base, base.points),
        parts: null,
      },
    ],
    null,
  );
}

// The ordinary day -------------------------------------------------------------------------

/**
 * What the forecast does with the day after a winter closing outside Missouri, its own settings
 * (`day_after_high` and `day_after_lent`, tools/day-after-switch.ts): vite.config.ts says it to the
 * site, and tools/school-pages-writer.ts to the school pages. A test, which has neither, reads the
 * panel with Missouri's number lent to no day.
 */
declare const __DAY_AFTER_LENT__: 'off' | 'alert_days' | 'on' | 'by_high' | undefined;

/** Whether every state's day with no alert has a start of its own right after a closing: the
 * chance of its forecast high (`by_high`), or Missouri's number (`on`). */
function everyDayAfter(): boolean {
  return (
    typeof __DAY_AFTER_LENT__ === 'string' &&
    (__DAY_AFTER_LENT__ === 'by_high' || __DAY_AFTER_LENT__ === 'on')
  );
}

/** One sentence after another, or the first alone. */
function joined(first: string, then: string | null): string {
  return then === null ? first : `${first} ${then}`;
}

/**
 * What a warning would do to a day with a watch out, at the forecast it has: raise it in every
 * district (`goes`), or in nearly every one (`can`), as the served chances of all of them say
 * (docs/predict.md, "A watch is out", has the counts). Null, and nothing is said of it, where it
 * mostly would not: a cold warning on a day the forecast's snow or ice raised already, or on one
 * that starts at another state's number for the day after a closing, or as high as that number by its
 * forecast high (a warning day there starts no lower than that same chance); and any alert where
 * the district said that school is on (a file from before Dec 25, 2026: a later one names no watch on
 * such a day).
 */
function riseOf(why: WhyDetail, alert: WatchKind, snowy: boolean): 'goes' | 'can' | null {
  if (why.reasons.some((line) => line.kind === 'said_open')) return null;
  const lent =
    (why.base.kind === 'state_record' && why.base.borrowed) ||
    (why.base.kind === 'after_high' && why.base.points >= 32);
  if (!snowy && !lent) return 'goes';
  return alert === 'extreme_cold_watch' ? null : 'can';
}

function ordinaryView(input: StepsInput): PlainWhyView | null {
  const why = input.detail.why;
  if (why === null) return null;
  const base = why.base;
  if (
    base.kind === 'class' ||
    base.kind === 'cold_start' ||
    base.kind === 'cold_morning' ||
    base.kind === 'state_level'
  )
    return null;
  const percent = Math.round(input.chance * 100);
  const d = input.district;
  const school = base.kind === 'pooled' && base.of === 'private_schools';
  // Only an alert day of the state's own record holds something of the district's own past.
  const past = pastPoints(input);
  const p = base.points - past;
  const weather = 'weather' in base ? (base.weather ?? null) : null;
  let text: string;
  let reason: string | null;
  const counted =
    base.kind === 'alert' || base.kind === 'pooled'
      ? base.alert
      : base.kind === 'state_record' || base.kind === 'after_high'
        ? (base.alert ?? null)
        : null;
  const named = counted ?? weather;
  if (named !== null && CLASS_OF[named] === undefined) return null;
  // The forecast's snow or ice raised a no-alert day (the snow-follow switch).
  const snowy = why.reasons.some((line) => line.kind === 'snow_total' || line.kind === 'ice');
  // A winter alert is out now, though none counts for this day: never "none is out".
  const out = why.alertOut === true;
  // Its own alert is over, though it still counts for the day: it was out for this weekday.
  const was = why.alertOver === true ? chanceFormat.weekday(input.day) : null;
  // That alert starts on this very day, too late to count for it (`alertFrom`): which one, when,
  // and why the chance leaves it out. Held back beside an outlook's line (off on the site: what its
  // own words need first is in docs/predict.md, "An alert that starts too late").
  const outlook = why.reasons.some((line) => line.kind === 'outlook');
  const from = outlook ? undefined : why.alertFrom;
  const late =
    from === undefined
      ? null
      : headline.late(from.alert, from.at, input.now ?? null, input.zones, snowy);
  // The moved line shown above says "Down from", while snow or ice in the forecast raises the day.
  const otherWay = against(input, true);
  // A watch is out for this day (`watch`): which, what it may bring, and that a warning would raise
  // the chance. Held back beside an outlook's line too, and where a late alert's line stands.
  const watch = outlook || late !== null ? undefined : why.watch;
  const watched = (raised: boolean): string | null =>
    watch === undefined
      ? null
      : headline.watch(
          watch.alert,
          chanceFormat.weekday(input.day),
          riseOf(why, watch.alert, snowy),
          raised,
          otherWay,
        );
  const calm = (): string | null =>
    late ??
    watched(snowy) ??
    (out ? headline.calmOut(snowy, otherWay) : headline.calm(p, snowy, otherWay));
  // The day after a day off, with no alert of its own.
  const afterOff = (): string | null =>
    late !== null
      ? `${headline.afterOut(input.day)} ${late}`
      : joined(
          out
            ? headline.afterOut(input.day, snowy, otherWay)
            : headline.after(input.day, p, snowy, otherWay),
          watched(false),
        );
  // A chance counted over other days than the day's own that name no alert is such a day: the
  // pipeline borrows days with no alert for no other (why.py, sayable). Where every such day has a
  // start of its own, the few that rule does not reach say nothing of it.
  const other = (): string | null =>
    named === null && !everyDayAfter() ? afterOff() : (late ?? watched(snowy));
  // The start's title names the alert or the calm day, so its line does not say it again.
  switch (base.kind) {
    case 'alert':
      text = `${row.ordOwn(d)} ${row.ordShare(p, true)}`;
      // Counted over other days than the day's own: no claim of what is out today.
      reason = base.borrowed ? null : headline.alertDays(base.alert, p, was);
      break;
    case 'day_after':
      text = `${row.ordOwn(d)} ${row.ordAfter} ${row.ordShare(p, true)}`;
      reason = afterOff();
      break;
    case 'similar_days': {
      text = `${row.ordOwn(d)} ${row.ordShare(p, true)}`;
      reason = base.borrowed
        ? other()
        : weather === null
          ? calm()
          : headline.alertDays(weather, p, was);
      break;
    }
    case 'pooled': {
      text = `${row.ordFrom(plain.ordinaryWhoOf(base.scope, d, school))} ${row.ordShare(p, false)}`;
      reason = base.borrowed
        ? other()
        : named === null
          ? calm()
          : headline.alertDays(named, p, was);
      break;
    }
    case 'state_record': {
      // The state's own school records: of an alert class's days, or of the day after; an ice
      // storm or blizzard warning day at its advisory days' share says the chance starts at least
      // that high, and so does an alert day right after a winter closing at the record of the day
      // after.
      if (base.floor === 'day_after') {
        if (named === null) return null;
        const lent = base.borrowed ? ` ${row.ordLent(base.state)}` : '';
        text = `${row.ordRecord(base.state)} ${row.ordRecordShare(p, true)} ${row.ordAfterFloor(named)}${lent}`;
        reason = headline.afterFloor(input.day, base.state, named, p, base.borrowed, was);
        break;
      }
      const after = base.after === true;
      const own = base.alert ?? base.weather ?? null;
      // How much of its start is the district's own past is not known: no count of its days.
      if (own !== null && input.unread === true && recordDay(base)) return unreadView(input, own);
      if (
        base.floor === 'advisory' &&
        (base.alert === 'ice_storm_warning' || base.alert === 'blizzard_warning')
      ) {
        text = `${row.ordRecordAlert(base.state, 'advisory', after)} ${row.ordRecordShare(p, false)} ${row.ordFloor(base.alert)}`;
        reason = headline.floorRecord(input.day, base.state, base.alert, after, p, was);
        break;
      }
      const day = own;
      if (day === 'ice_storm_warning' || day === 'blizzard_warning') return null;
      // Missouri's record of the day after, lent to a district of another state, says so.
      const lent = base.borrowed ? ` ${row.ordLent(base.state)}` : '';
      text =
        day === null
          ? `${row.ordRecord(base.state, late !== null, watch !== undefined)} ${row.ordRecordShare(p, true)}${lent}`
          : `${row.ordRecordAlert(base.state, day, after)} ${row.ordRecordShare(p, false)}`;
      reason =
        day === null
          ? joined(
              headline.afterRecord(input.day, base.state, p, base.borrowed),
              late ?? watched(snowy),
            )
          : headline.alertRecord(input.day, base.state, day, after, p, was);
      break;
    }
    case 'after_high': {
      // The day after a winter closing by its forecast high; an alert day starts at that chance or higher.
      // The list is Missouri's, so another state at its level says that it is lent; one that starts
      // lower says why it does.
      const here = input.state === 'MO' || input.state === 'KY';
      text = row.ordHigh(
        p,
        base.high,
        base.lower && here ? 'here' : base.lower,
        late !== null,
        watch !== undefined,
      );
      const lent = base.lower || input.state === 'MO' ? '' : ` ${row.ordLent('MO')}`;
      if (named === null) {
        text = `${text}${lent}`;
        // Snow or ice that raised it is said once: by the late alert's line, the watch's, or alone.
        reason = joined(
          headline.afterHigh(input.day, base.high, snowy),
          late ?? watched(snowy) ?? headline.calmOut(snowy, otherWay),
        );
        break;
      }
      if (base.high === null) return null;
      text = `${text} ${row.ordHighFloor(named, p)}${lent}`;
      reason = headline.highFloor(input.day, base.high, named, was);
      break;
    }
    case 'days_off':
      // The state's own school records too: first days back after days off a storm was out over.
      text = `${row.ordDaysOff(base.state, base.storm, late !== null, watch !== undefined)} ${row.ordShare(p, false)}`;
      reason = joined(headline.daysOff(base.state, base.storm, p), late ?? watched(snowy));
      break;
  }
  // Its own past where it moved the day more than every line: then the start says that an alert is
  // over, as the headline does not.
  const lines = why.reasons.map((line, k) => lineRow(input, line, k, d));
  const moved = pastReason(input, past, d, lines);
  if (moved !== null) {
    reason = moved;
    if (was !== null) text = `${row.startOver(p)} ${text}`;
  }
  // The district's own word leaves 1%: no other reason may argue for more under it.
  if (why.reasons.some((line) => line.kind === 'said_open')) reason = headline.saidOpen(d);
  const title =
    named !== null
      ? build.startTitle(named)
      : base.kind === 'day_after' || base.kind === 'state_record' || base.kind === 'after_high'
        ? build.startAfter
        : base.kind === 'days_off'
          ? build.startDaysOff
          : late !== null
            ? build.startLate
            : watch !== undefined
              ? build.startWatch
              : out
                ? build.startCalmOut
                : build.startCalm;
  const rows: WhyRowView[] = [
    { key: 'start', number: plain.startLabel(p), points: p, title, text, parts: null },
    ...pastRows(input, past, d),
    ...lines,
  ];
  return finish(percent, reason, rows, null);
}

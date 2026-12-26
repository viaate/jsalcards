/**
 * What the site says of the day after a winter closing (docs/predict.md, "The day after a winter
 * closing, by the forecast high" and "The day after a winter closing in every state"): the page How
 * Snowlight guesses (src/copy-how.ts) tells of the rule the forecast uses, and the school panel
 * (src/app/steps.ts) says of a day no such rule reaches that school was off the day before. THE
 * SWITCHES are the forecast's own, two lines of one file, pipeline/config/predict.yaml: `serve`
 * under `model.day_after_high`, and `day_after_lent` under `model`, which decides where the first is
 * off. This reads those lines, so the words are what the pass does, and turning one changes nothing
 * here. vite.config.ts hands the answer to the site as __DAY_AFTER_LENT__, and
 * school-pages-writer.ts to the school pages. The page also names the states that start higher, lower
 * or at one number, from three more lines of `model.day_after_high` (`full`, `lower` and `mo_ky`):
 * :func:`dayAfterHigh`, as __DAY_AFTER_HIGH__. The panel needs none of them: a file says of each day
 * what it started from.
 */
import { readFileSync } from 'node:fs';

import type { NextDayHigh, nextDayCopy } from '../src/copy-how.ts';
import { PREDICT_CONFIG } from './days-off-switch.ts';

const SETTINGS = [
  'off',
  'alert_days',
  'on',
] as const satisfies readonly (keyof typeof nextDayCopy)[];

/** What the day after a winter closing starts at: in every state the chance of its forecast high
 * (`by_high`), else Missouri's number, lent to every state's day (`on`), to the days with an alert
 * alone (`alert_days`) or to none (`off`). Throws unless each line is there once, one of its words in
 * its quotes, as the pipeline refuses any other. */
export function dayAfterLent(
  config: string = readFileSync(PREDICT_CONFIG, 'utf8'),
): keyof typeof nextDayCopy {
  const lent = lentTo(config);
  return byHigh(config) ? 'by_high' : lent;
}

/** What the page says of the rule by the forecast high. Throws unless each line is there once, with
 * a value the pipeline takes too: `flat` with either quotes or none, as YAML reads all three as that
 * word, so no such slip turns the numbers and stops the words. */
export function dayAfterHigh(config: string = readFileSync(PREDICT_CONFIG, 'utf8')): NextDayHigh {
  const states = one(config, 'full', /^\[ *((?:mo|ky|wv|nm)(?: *, *(?:mo|ky|wv|nm))*) *\]$/u)
    .split(',')
    .map((state) => state.trim());
  const lower = Number(one(config, 'lower', /^(\d+(?:\.\d+)?|\.\d+)$/u));
  const moKy = one(config, 'mo_ky', /^(\d+(?:\.\d+)?|\.\d+|flat|"flat"|'flat')$/u);
  const less = moKy.includes('flat') ? 'flat' : Number(moKy);
  if (new Set(states).size !== states.length || !states.includes('mo')) {
    throw new Error('day-after-switch: full names mo, and each state once');
  }
  if (lower === 0 || (less !== 'flat' && less > lower)) {
    throw new Error('day-after-switch: lower is over 0, and mo_ky at most lower');
  }
  return {
    full: (['KY', 'WV', 'NM'] as const).filter((state) => states.includes(state.toLowerCase())),
    lower,
    moKy: less,
    held: lentTo(config) !== 'off',
  };
}

/** The value of one line of `model.day_after_high`, in the form `as` asks for. */
function one(config: string, key: string, as: RegExp): string {
  const lines = blockOf(config).filter((line) => line.trimStart().startsWith(`${key}:`));
  const value = /^ {4}\w+: (.*?)\s*(?:#.*)?$/u.exec(lines[0] ?? '')?.[1] ?? '';
  const said = as.exec(value)?.[1];
  if (lines.length !== 1 || said === undefined) {
    throw new Error(`day-after-switch: predict.yaml has no one line ${key} under day_after_high`);
  }
  return said;
}

/** The lines of `model.day_after_high`. */
function blockOf(config: string): string[] {
  return (/^ {2}day_after_high:\n((?: {4,}\S.*\n)+)/mu.exec(config)?.[1] ?? '').split('\n');
}

/** Whether, and on which days, other states take Missouri's number (`day_after_lent`). */
function lentTo(config: string): (typeof SETTINGS)[number] {
  const lines = config.split('\n').filter((line) => /^ *day_after_lent:/u.test(line));
  const said = /^ {2}day_after_lent: "(\w+)"\s*(?:#.*)?$/u.exec(lines[0] ?? '')?.[1];
  const found = SETTINGS.find((setting) => setting === said);
  if (lines.length !== 1 || found === undefined) {
    throw new Error(
      'day-after-switch: predict.yaml has no one line day_after_lent: "off", "alert_days" or "on"',
    );
  }
  return found;
}

/** Whether the day after a winter closing follows its forecast high. */
function byHigh(config: string): boolean {
  const lines = blockOf(config).filter((line) => /^ *serve:/u.test(line));
  const said = /^ {4}serve: "(on|off)"\s*(?:#.*)?$/u.exec(lines[0] ?? '')?.[1];
  if (lines.length !== 1 || said === undefined) {
    throw new Error(
      'day-after-switch: predict.yaml has no one line serve: "on" or "off" under day_after_high',
    );
  }
  return said === 'on';
}

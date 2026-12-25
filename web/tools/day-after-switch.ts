/**
 * What the site says of the day after a winter closing (docs/predict.md, "The day after a winter
 * closing, by the forecast high" and "The day after a winter closing in every state"): the page How
 * Snowlight guesses (src/copy-how.ts) tells of the rule the forecast uses, and the school panel
 * (src/app/steps.ts) says of a day no such rule reaches that school was off the day before. THE
 * SWITCHES are the forecast's own, two lines of one file, pipeline/config/predict.yaml: `serve`
 * under `model.day_after_high`, and `day_after_lent` under `model`, which decides where the first is
 * off. This reads those lines, so the words are what the pass does, and turning one changes nothing
 * here. vite.config.ts hands the answer to the site as __DAY_AFTER_LENT__, and
 * school-pages-writer.ts to the school pages.
 */
import { readFileSync } from 'node:fs';

import type { nextDayCopy } from '../src/copy-how.ts';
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
  const lines = config.split('\n').filter((line) => /^ *day_after_lent:/u.test(line));
  const said = /^ {2}day_after_lent: "(\w+)"\s*(?:#.*)?$/u.exec(lines[0] ?? '')?.[1];
  const found = SETTINGS.find((setting) => setting === said);
  if (lines.length !== 1 || found === undefined) {
    throw new Error(
      'day-after-switch: predict.yaml has no one line day_after_lent: "off", "alert_days" or "on"',
    );
  }
  return byHigh(config) ? 'by_high' : found;
}

/** Whether the day after a winter closing follows its forecast high. */
function byHigh(config: string): boolean {
  const block = /^ {2}day_after_high:\n((?: {4,}\S.*\n)+)/mu.exec(config)?.[1] ?? '';
  const lines = block.split('\n').filter((line) => /^ *serve:/u.test(line));
  const said = /^ {4}serve: "(on|off)"\s*(?:#.*)?$/u.exec(lines[0] ?? '')?.[1];
  if (lines.length !== 1 || said === undefined) {
    throw new Error(
      'day-after-switch: predict.yaml has no one line serve: "on" or "off" under day_after_high',
    );
  }
  return said === 'on';
}

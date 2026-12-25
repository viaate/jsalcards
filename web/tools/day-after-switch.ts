/**
 * Where the page How Snowlight guesses (src/copy-how.ts) says that Missouri's number for the day
 * after a winter closing is used (docs/predict.md, "The day after a winter closing in every state"),
 * and whether the school panel (src/app/steps.ts) says of a day it does not reach that school was
 * off the day before. THE SWITCH is the forecast's own, one line of one file: `day_after_lent` under
 * `model` in pipeline/config/predict.yaml. This reads that line, so the words are what the pass does,
 * and turning it changes nothing here. vite.config.ts hands the answer to the site as
 * __DAY_AFTER_LENT__, and school-pages-writer.ts to the school pages.
 */
import { readFileSync } from 'node:fs';

import type { nextDayCopy } from '../src/copy-how.ts';
import { PREDICT_CONFIG } from './days-off-switch.ts';

const SETTINGS = [
  'off',
  'alert_days',
  'on',
] as const satisfies readonly (keyof typeof nextDayCopy)[];

/** What the settings lend: the number to every day (`on`), to the days with an alert alone
 * (`alert_days`) or to none (`off`). Throws unless the line is there once, one of the three in its
 * quotes, as the pipeline refuses any other. */
export function dayAfterLent(
  config: string = readFileSync(PREDICT_CONFIG, 'utf8'),
): (typeof SETTINGS)[number] {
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

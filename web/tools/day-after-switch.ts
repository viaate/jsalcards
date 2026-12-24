/**
 * Whether the page How Snowlight guesses (src/copy-how.ts) says that Missouri's number for the day
 * after a winter closing is used in every state (docs/predict.md, "The day after a winter closing
 * in every state"). THE SWITCH is the forecast's own, one line of one file: `day_after_lent` under
 * `model` in pipeline/config/predict.yaml. This reads that line, so the page says what the pass
 * does, and turning it on or off changes nothing here. vite.config.ts hands the answer to the page
 * as __DAY_AFTER_LENT__.
 */
import { readFileSync } from 'node:fs';

import { PREDICT_CONFIG } from './days-off-switch.ts';

/** Whether the settings lend the number. Throws unless the line is there once, "on" or "off" in its
 * quotes, as the pipeline refuses any other. */
export function dayAfterLent(config: string = readFileSync(PREDICT_CONFIG, 'utf8')): boolean {
  const lines = config.split('\n').filter((line) => /^ *day_after_lent:/u.test(line));
  const said = /^ {2}day_after_lent: "(on|off)"\s*(?:#.*)?$/u.exec(lines[0] ?? '')?.[1];
  if (lines.length !== 1 || said === undefined) {
    throw new Error('day-after-switch: predict.yaml has no one line day_after_lent: "on" or "off"');
  }
  return said === 'on';
}

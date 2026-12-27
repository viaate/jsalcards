/**
 * Whether the page How Snowlight guesses (src/copy-how.ts) tells of a storm over the days off
 * (docs/predict.md, "A storm over the days off"). THE SWITCH is the forecast's own, one line of one
 * file: `serve` under `model.days_off.mo` in pipeline/config/predict.yaml. This reads that line, so
 * the page tells of the rule exactly when the pass uses it, and turning it on or off changes
 * nothing here. vite.config.ts hands the answer to the page as __DAYS_OFF__.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** The forecast's settings, as the pipeline reads them. */
export const PREDICT_CONFIG = path.resolve(
  import.meta.dirname,
  '../../pipeline/config/predict.yaml',
);

/** Whether the settings turn the rule on. Throws unless the line is there once, "on" or "off" in
 * its quotes, as the pipeline refuses any other. */
export function daysOffServed(config: string = readFileSync(PREDICT_CONFIG, 'utf8')): boolean {
  const block = /^ {2}days_off:\n((?: {4,}\S.*\n)+)/mu.exec(config)?.[1] ?? '';
  const lines = block.split('\n').filter((line) => /^ *serve:/u.test(line));
  const said = /^ {6}serve: "(on|off)"\s*(?:#.*)?$/u.exec(lines[0] ?? '')?.[1];
  if (lines.length !== 1 || said === undefined) {
    throw new Error('days-off-switch: predict.yaml has no one line serve: "on" or "off" for mo');
  }
  return said === 'on';
}

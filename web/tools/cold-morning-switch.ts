/**
 * Whether the page How Snowlight guesses (src/copy-how.ts) tells of a very cold morning with no cold
 * warning out (docs/predict.md, "A very cold morning with no warning"). THE SWITCH is the
 * forecast's own, one line of one file: `serve` under `cold_morning` in
 * pipeline/config/predict.yaml, which counts only while `cold_start` is on too. This reads both, so
 * the page tells of the rule exactly when the pass uses it, and turning it on or off changes
 * nothing here. vite.config.ts hands the answer to the page as __COLD_MORNING__.
 */
import { readFileSync } from 'node:fs';

import { PREDICT_CONFIG } from './days-off-switch.ts';

/** Whether a top block's own `serve` is "on". Throws unless the line is there once, "on" or "off"
 * in its quotes, as the pipeline refuses any other. */
function served(config: string, block: 'cold_morning' | 'cold_start'): boolean {
  const body = new RegExp(`^${block}:\\n((?: {2,}\\S.*\\n?)+)`, 'mu').exec(config)?.[1] ?? '';
  const lines = body.split('\n').filter((line) => /^ *serve:/u.test(line));
  const said = /^ {2}serve: "(on|off)"\s*(?:#.*)?$/u.exec(lines[0] ?? '')?.[1];
  if (lines.length !== 1 || said === undefined) {
    throw new Error(
      `cold-morning-switch: predict.yaml has no one line serve: "on" or "off" for ${block}`,
    );
  }
  return said === 'on';
}

/** Whether the settings turn the rule on. */
export function coldMorningServed(config: string = readFileSync(PREDICT_CONFIG, 'utf8')): boolean {
  const [morning, start] = [served(config, 'cold_morning'), served(config, 'cold_start')];
  return morning && start;
}

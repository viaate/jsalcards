/**
 * The words of a storm's reel, from the facts to the voice:
 *
 *   node video/script-cli.ts facts --day 2026-12-15 --place michigan
 *   node video/script-cli.ts check michigan.script.json
 *   node video/script-cli.ts speak michigan.script.json
 *
 * `facts` prints what there is to say; a person or an agent writes the script from it
 * (script-check.ts has its form). `check` holds the script to the record and pays nothing.
 * `speak` does the same, then buys the voice (voice.ts) and says when each word is heard.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

import { isDay } from './record.ts';
import type { Checked } from './script-check.ts';
import { readScene } from './script-day.ts';
import { factsOf } from './script-facts.ts';
import { holdScript, planOf } from './script-run.ts';
import { throughProxy } from './proxy.ts';
import { outside } from './voice-net.ts';
import { readLetters } from './voice-times.ts';
import { keepVoice, speak } from './voice.ts';
import { clockText, numberText } from './words.ts';

/** What is said of a day whose record is not whole yet. */
const CHANGES = 'can still change: check the script again after 6:30 PM ET that day';

const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

/** Says what is wrong and what to look at; whether nothing is wrong. */
function tellOf({ wrong, look }: Pick<Checked, 'wrong' | 'look'>): boolean {
  for (const line of wrong) say(`WRONG    ${line}`);
  for (const line of look) say(`Look at  ${line}`);
  if (wrong.length > 0) process.exitCode = 1;
  return wrong.length === 0;
}

const USAGE = `node video/script-cli.ts facts --day YYYY-MM-DD --place michigan
node video/script-cli.ts check SCRIPT.json
node video/script-cli.ts speak SCRIPT.json [--free (only a voice that is paid for already)]
node video/script-cli.ts keep SCRIPT.json --sound FILE.mp3 --times FILE.json (a voice made elsewhere)`;

async function main(): Promise<void> {
  const { values: args, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      day: { type: 'string' },
      place: { type: 'string' },
      free: { type: 'boolean', default: false },
      sound: { type: 'string' },
      times: { type: 'string' },
    },
  });
  const [command, file] = positionals;
  if (
    command === 'facts' &&
    args.day !== undefined &&
    isDay(args.day) &&
    args.place !== undefined
  ) {
    const { scene, whole } = await readScene(args.day, args.place);
    if (!whole) say(`${args.day} ${CHANGES}`);
    for (const line of factsOf(scene)) say(line);
    return;
  }
  if (file === undefined || !['check', 'speak', 'keep'].includes(command ?? '')) {
    say(USAGE);
    process.exitCode = 1;
    return;
  }
  const held = await holdScript(file);
  const { script, told, result } = held;
  if (!told.whole) say(`${script.day} ${CHANGES}`);
  if (!tellOf(result)) return;
  const folder = dirname(resolve(file));
  if (command === 'check') {
    say(`good: ${numberText(script.text.length)} letters`);
    return;
  }
  if (command === 'keep') {
    if (args.sound === undefined || args.times === undefined) throw new Error(USAGE);
    const letters = readLetters(JSON.parse(readFileSync(args.times, 'utf8')));
    keepVoice(script.text, folder, { sound: readFileSync(args.sound), letters });
  }
  const spoken = await speak(script.text, folder, outside, {
    free: args.free || command === 'keep',
  });
  const plan = planOf(held, spoken);
  for (const line of plan.lines) say(line);
  const { cut, pairs } = plan;
  say(`the clock: ${pairs.map(([s, m]) => `${s.toFixed(2)} s ${clockText(m)}`).join(', ')}`);
  say(
    `${spoken.sound}: from ${cut.skip.toFixed(2)} s, the video is ${cut.seconds.toFixed(2)} s; ` +
      `${numberText(spoken.paid)} letters paid for`,
  );
  tellOf(plan);
}

throughProxy();
try {
  await main();
} catch (error) {
  for (let at: unknown = error; at instanceof Error; at = at.cause) {
    process.stderr.write(`${at.message}\n`);
  }
  process.exitCode = 1;
}

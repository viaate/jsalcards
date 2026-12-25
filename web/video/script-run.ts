/** A script's file held to its day, and its voice held to the picture: what each command needs. */
import { readFileSync } from 'node:fs';

import { checkScript, readScript } from './script-check.ts';
import type { Checked, Script } from './script-check.ts';
import { readScene } from './script-day.ts';
import type { ToldScene } from './script-day.ts';
import { voicePlan } from './voice-plan.ts';
import type { VoicePlan } from './voice-plan.ts';
import { heardIn, loudness, readSound } from './voice-sound.ts';
import type { Spoken } from './voice.ts';

export interface Held {
  readonly script: Script;
  readonly told: ToldScene;
  readonly result: Checked;
}

export const scriptIn = (file: string): Script =>
  readScript(JSON.parse(readFileSync(file, 'utf8')));

export const holdTo = (script: Script, told: ToldScene): Held => ({
  script,
  told,
  result: checkScript(script, told.scene, told.names, told.parts),
});

/** The script in `file`, held to the site's record of its day. */
export async function holdScript(file: string): Promise<Held> {
  const script = scriptIn(file);
  return holdTo(script, await readScene(script.day, script.place));
}

export const planOf = ({ result, told }: Held, { sound, letters }: Spoken): VoicePlan =>
  voicePlan(result, told.scene, letters, heardIn(loudness(readSound(sound))));

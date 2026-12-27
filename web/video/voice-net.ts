/** How the voice (voice.ts) reaches ElevenLabs from a command. */
import process from 'node:process';

import type { Outside } from './voice.ts';

export const outside: Outside = {
  fetch,
  key: process.env.ELEVENLABS_API_KEY,
  wait: (ms) => new Promise((done) => setTimeout(done, ms)),
  now: Date.now,
};

/**
 * The paid voice: ElevenLabs' text to speech with the time of each character
 * (elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps, read Dec 2026).
 *
 * It asks for the key in the header xi-api-key. The key is added on the way out by the network
 * this runs in, so this code never holds, reads or prints one. A call costs money, by the
 * character, and one that failed late may have been charged: so it is made once, never again by
 * itself, and every answer is kept as it came (voice.ts) before it is read.
 */
import { wordsOf } from './voice.ts';
import type { Answer, Engine } from './voice.ts';

export const HOST = 'https://api.elevenlabs.io';
const TIMEOUT_MS = 120_000;
/** The longest text sent: no script is near it, so a longer one is a mistake. */
export const MOST_CHARACTERS = 900;

export interface Choice {
  /** The voice's id, from the account's own list. */
  readonly voice: string;
  readonly model?: string;
  readonly speed?: number;
  readonly stability?: number;
}

interface Alignment {
  readonly characters: readonly string[];
  readonly character_start_times_seconds: readonly number[];
  readonly character_end_times_seconds: readonly number[];
}

/** What the service answered, read into a sound and its words. */
export function readAnswer(value: unknown, text: string, note?: string): Answer {
  const { audio_base64: sound, alignment } = (value ?? {}) as {
    audio_base64?: unknown;
    alignment?: Alignment | null;
  };
  if (typeof sound !== 'string' || sound === '') throw new Error('ElevenLabs sent no sound');
  // `alignment` is of the text as sent; `normalized_alignment` is of it with numbers spelled out.
  if (alignment === null || alignment === undefined) throw new Error('ElevenLabs sent no times');
  const { characters, character_start_times_seconds, character_end_times_seconds } = alignment;
  if (characters.join('') !== text) throw new Error('ElevenLabs timed another text');
  // One character here can be two of JavaScript's: its times are given to both.
  const spread = (times: readonly number[]): number[] =>
    characters.flatMap((c, i) => Array.from({ length: c.length }, () => times[i] ?? Number.NaN));
  const words = wordsOf(
    text,
    spread(character_start_times_seconds),
    spread(character_end_times_seconds),
  );
  if (words.some(({ start, end }) => !Number.isFinite(start) || !Number.isFinite(end))) {
    throw new Error('ElevenLabs left out some times');
  }
  return {
    sound: Buffer.from(sound, 'base64'),
    type: 'mp3',
    words,
    ...(note === undefined ? {} : { note }),
  };
}

export function elevenLabs(choice: Choice, ask: typeof fetch = fetch): Engine {
  if (!/^[A-Za-z0-9]{8,64}$/.test(choice.voice)) throw new Error('--voice-id is no voice');
  const settings = {
    voice: choice.voice,
    model: choice.model ?? 'eleven_multilingual_v2',
    speed: choice.speed ?? 1,
    stability: choice.stability ?? 0.5,
    format: 'mp3_44100_128',
  };
  return {
    name: 'elevenlabs',
    settings,
    synthetic: true,
    async speak(text, raw) {
      const before = raw.read();
      if (before !== null) return readAnswer(JSON.parse(before) as unknown, text);
      if (text.length > MOST_CHARACTERS) throw new Error('the script is too long to pay for');
      const response = await ask(
        `${HOST}/v1/text-to-speech/${settings.voice}/with-timestamps?output_format=${settings.format}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            text,
            model_id: settings.model,
            voice_settings: { stability: settings.stability, speed: settings.speed },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (!response.ok) {
        // Its words say what is wrong (no key, no credit, no such voice); cut short, for the log.
        const why = (await response.text()).slice(0, 300);
        throw new Error(`ElevenLabs answered ${String(response.status)}: ${why}`);
      }
      const answer = await response.text();
      raw.write(answer);
      return readAnswer(
        JSON.parse(answer) as unknown,
        text,
        response.headers.get('request-id') ?? undefined,
      );
    },
  };
}

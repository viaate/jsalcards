/** The captions: one short phrase at a time, each word bright from the moment it is said. */
import type { Phrase } from './script.ts';

/** The caption on the screen at `t` seconds: the last one begun; the first before any. */
export function phraseAt(phrases: readonly Phrase[], t: number): Phrase | null {
  let now: Phrase | null = phrases[0] ?? null;
  for (const phrase of phrases) if (phrase.from <= t + 1e-6) now = phrase;
  return now;
}

/** Writes captions into `box`, an element the look has placed: answers with its paint. */
export function mountCaptions(
  box: HTMLElement,
  phrases: readonly Phrase[],
  { dim = 0.42 }: { dim?: number } = {},
): (t: number) => void {
  let shown: Phrase | null = null;
  let words: HTMLElement[] = [];
  return (t) => {
    const phrase = phraseAt(phrases, t);
    if (phrase !== shown) {
      shown = phrase;
      box.textContent = '';
      words = (phrase?.words ?? []).map(({ text }, i) => {
        const word = document.createElement('span');
        word.textContent = text;
        if (i > 0) box.append(' ');
        box.append(word);
        return word;
      });
    }
    phrase?.words.forEach(({ from }, i) => {
      const word = words[i];
      if (word !== undefined) word.style.opacity = t + 1e-6 >= from ? '1' : String(dim);
    });
  };
}

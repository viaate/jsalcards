/** What a look is: it opens a job on the page, then draws any frame of it asked for. */
import type { TalkJob } from './spoken-job.ts';

export interface Canvas {
  /** The picture, 1080 by 1920, under the words. */
  readonly g: CanvasRenderingContext2D;
  /** The words' layer, 360 by 640 CSS pixels, over the picture. */
  readonly words: HTMLElement;
}

export type Paint = (t: number, frame: number) => Promise<void>;
export type Look<J extends TalkJob> = (job: J, canvas: Canvas) => Promise<Paint>;

/** The part of the screen every app leaves free (docs/video.md), in CSS pixels. */
export const SAFE = {
  left: 40,
  top: 96,
  right: 320,
  bottom: 420,
  /** Below `turn` the apps' buttons take more. */ turn: 280,
  rightBelow: 260,
};

export const clamp = (t: number): number => Math.min(1, Math.max(0, t));
export const smooth = (t: number): number => {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
};

/** A line of words on the page, placed in CSS pixels; its style may be anything. */
export function line(root: HTMLElement, style: Partial<CSSStyleDeclaration>): HTMLElement {
  const element = document.createElement('div');
  Object.assign(element.style, {
    position: 'absolute',
    whiteSpace: 'nowrap',
    fontWeight: '700',
    lineHeight: '1',
    transformOrigin: '0 100%',
    fontVariantNumeric: 'tabular-nums',
    textShadow: '0 0 3px #000, 0 0 8px #000, 0 0 14px rgb(0 0 0 / 0.8)',
  });
  Object.assign(element.style, style);
  root.append(element);
  return element;
}

/** Sets a line's words at `size`, or as much smaller as they must be to fit `wide`. */
export function fitted(element: HTMLElement, words: string, size: number, wide: number): void {
  element.textContent = words;
  element.style.fontSize = `${String(size)}px`;
  const width = element.getBoundingClientRect().width;
  if (width > wide) element.style.fontSize = `${String((size * wide) / width)}px`;
}

import type { Locator } from '@playwright/test';

import { contrast } from '../src/theme/themes';

/**
 * How far an element's words stand out from what is painted behind them (WCAG 2, 4.5 or more for
 * text of this size): its color, or its placeholder's, over every ground from its own out to the
 * first solid one.
 */
export async function contrastOf(words: Locator, part?: '::placeholder'): Promise<number> {
  const [ink, ground] = await words.evaluate((element, pseudo) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const brush = canvas.getContext('2d', { willReadFrequently: true });
    if (brush === null) throw new Error('no canvas to mix the colors on');
    const layers: string[] = [];
    for (let at: Element | null = element; at !== null; at = at.parentElement) {
      const color = getComputedStyle(at).backgroundColor;
      layers.unshift(color);
      brush.clearRect(0, 0, 1, 1);
      brush.fillStyle = color;
      brush.fillRect(0, 0, 1, 1);
      if (brush.getImageData(0, 0, 1, 1).data[3] === 255) break;
    }
    const mixed = (colors: string[]): string => {
      brush.clearRect(0, 0, 1, 1);
      for (const color of colors) {
        brush.fillStyle = color;
        brush.fillRect(0, 0, 1, 1);
      }
      const rgb = [...brush.getImageData(0, 0, 1, 1).data].slice(0, 3);
      return `#${rgb.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
    };
    return [mixed([...layers, getComputedStyle(element, pseudo).color]), mixed(layers)];
  }, part);
  return contrast(ink, ground);
}

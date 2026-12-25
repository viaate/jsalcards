/** Asking again for a part of the map that did not come: for load.ts, the page and the map's own code. */

/**
 * Tells the page's head that a part of the site did not come, as Vite does for a failed import
 * and nothing does for a fetched file (index.html): another mode's mark comes off, so Schools
 * shows whole meanwhile.
 */
export function tellLost(): void {
  dispatchEvent(new Event('vite:preloadError'));
}

/**
 * What `ask` brings, asked again up to `left` times while it fails: after a second, then two, and
 * so on, the head told each time (tellLost). A browser that keeps a module whose request failed
 * failed for as long as the page is open fails each later try at once, asking for nothing
 * (src/app/map-lost.ts).
 */
export async function askAgain<T>(ask: () => Promise<T>, left = 5): Promise<T> {
  for (let wait = 1_000; left > 0; left -= 1, wait *= 2) {
    try {
      return await ask();
    } catch {
      tellLost();
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return ask();
}

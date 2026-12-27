/** Waits inside the page, told of in a turn of their own. */
import type { Page } from '@playwright/test';

/**
 * Waits until every font the page has asked for is in.
 *
 * The page's own work waits on the same promise, so ending there would leave that work between
 * the end of the wait and its answer. Chromium 141 holds the promise of a wait weakly: once it is
 * settled, a garbage collection before the answer is read throws it away ("Promise was
 * collected", which Playwright words as "Execution context was destroyed, most likely because of
 * a navigation"). A timer's turn has none of the page's work in it (docs/checks.md).
 * Not for a page with its scripts off, where no timer runs.
 */
export async function fontsReady(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => setTimeout(resolve));
  });
}

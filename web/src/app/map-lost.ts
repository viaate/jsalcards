/**
 * The last step for a map that did not come however often its code and its
 * bundled files were asked for (map/basemap/load.ts askAgain). A browser may
 * keep a module that failed failed for as long as the page is open, and an
 * older build's files may be gone: a new page has them, so the page loads
 * again, not twice in a row (index.html snowlightLost; the ten minutes are
 * the page's, so a panel's code lost within them loads it no more). Only once
 * the page's own address answers: offline, the page stays, with search and the
 * panels as they were. And only with no panel, menu or dialog open then, no
 * words in the search field (App.svelte's has-query) and nothing in focus to
 * lose, asked last, as any may come while the answer does. Each is asked for
 * by name: nothing is in focus in a window behind another, or once a phone's
 * keyboard is put away.
 * Rejects with `error`, the map's, or with the page's own when its address
 * gave no answer at all.
 */
export async function mapLost(error: unknown): Promise<never> {
  if (
    !(await fetch(location.href)).ok ||
    document.querySelector('.detail,.menu,:focus,.has-query,[aria-modal]')
  )
    throw error;
  return self.snowlightLost(error);
}

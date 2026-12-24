/**
 * The last step for a map that did not come however often its code and its
 * bundled files were asked for (map/basemap/load.ts askAgain). A browser may
 * keep a module that failed failed for as long as the page is open, and an
 * older build's files may be gone: a new page has them, so the page loads
 * again, not twice in a row (index.html snowlightLost). Only with no panel
 * open and nothing in focus to lose, and only once the page's own address
 * answers: offline, the page stays, with search and the panels as they were.
 * Rejects with `error`, the map's.
 */
export async function mapLost(error: unknown): Promise<never> {
  if (document.querySelector('.detail,:focus') || !(await fetch(location.href)).ok) throw error;
  return self.snowlightLost(error);
}
